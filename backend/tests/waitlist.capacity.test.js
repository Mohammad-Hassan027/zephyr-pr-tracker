/**
 * waitlist.capacity.test.js
 *
 * End-to-end integration tests for Capacity & Waitlist Management:
 * 1. Maximum capacity, live remaining-seat count, and automatic 'full' state.
 * 2. Waitlist registration when event is full (FIFO queue, waitlistEnabled=false rejection).
 * 3. Automatic waitlist promotion on rejection of an approved registration.
 * 4. Automatic waitlist promotion on participant self-cancellation & reviewer cancellation.
 * 5. Paid event waitlist promotion flow (needs_correction awaits Razorpay Checkout).
 * 6. Admin capacity override (upward with auto-promotion & downward below approvedCount) with audit history.
 */

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";

import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import { createSessionToken } from "../utils/auth.js";
import errorHandler from "../middleware/errorHandler.js";
import eventsRoutes from "../routes/events.js";
import registrationsRoutes from "../routes/registrations.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";

describe("Capacity & Waitlist Management Suite", () => {
  let server;
  let baseUrl;
  let club;
  let adminToken;

  before(async () => {
    await setupTestDb();
    await Club.deleteMany({});
    await Event.deleteMany({});
    await Registration.deleteMany({});

    club = await Club.create({
      name: "Capacity Test Club",
      slug: "cap-test-club",
      email: "captest@example.com",
      passwordHash: "hash123",
      status: "approved",
    });

    adminToken = createSessionToken({
      role: "club",
      clubId: club._id.toString(),
      clubSlug: club.slug,
    });

    const app = express();
    app.use(express.json());
    app.use("/api/events", eventsRoutes);
    app.use("/api/registrations", registrationsRoutes);
    app.use(errorHandler);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await teardownTestDb();
  });

  it("1. Tracks remaining seats, auto-switches to full, enqueues waitlist, and promotes on reject/cancel", async () => {
    const futureDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    // Create free capped event (capacity = 2)
    const createRes = await fetch(`${baseUrl}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: "Waitlist Free Summit",
        slug: "waitlist-free-summit",
        date: futureDate,
        venue: "Main Hall",
        fee: 0,
        capacity: 2,
      }),
    });
    assert.equal(createRes.status, 201);

    // Verify initial live capacity state
    let detailRes = await fetch(`${baseUrl}/events/waitlist-free-summit?club=${club.slug}`);
    assert.equal(detailRes.status, 200);
    let detail = await detailRes.json();
    assert.equal(detail.capacity, 2);
    assert.equal(detail.approvedCount, 0);
    assert.equal(detail.remainingCapacity, 2);
    assert.equal(detail.isFull, false);
    assert.equal(detail.registrationStatus, "open");
    assert.equal(detail.capacityHistory, undefined, "Public response must not leak capacityHistory");

    // Submit and approve 2 attendees to fill capacity
    const submitApproved = async (idx) => {
      const regRes = await fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: idx === 1 ? "Ada Lovelace" : "Grace Hopper",
          studentEmail: `student${idx}@example.com`,
          studentPhone: `987654320${idx}`,
          college: "Test Institute",
          amount: 0,
          clubSlug: club.slug,
          eventSlug: "waitlist-free-summit",
        }),
      });
      assert.equal(regRes.status, 201);
      const regBody = await regRes.json();
      assert.equal(regBody.status, "approved");
      const savedRegistration = await Registration.findById(regBody.id);
      assert.ok(savedRegistration.regNo);
      return regBody;
    };

    const s1 = await submitApproved(1);
    const s2 = await submitApproved(2);

    // Event should automatically report full state
    detailRes = await fetch(`${baseUrl}/events/waitlist-free-summit?club=${club.slug}`);
    detail = await detailRes.json();
    assert.equal(detail.approvedCount, 2);
    assert.equal(detail.remainingCapacity, 0);
    assert.equal(detail.isFull, true);
    assert.equal(detail.registrationStatus, "full");

    // 3rd and 4th registrations join waitlist WITHOUT payment screenshot
    const submitWaitlist = async (idx) => {
      const res = await fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: `Waitlist ${idx}`,
          studentEmail: `waitlist${idx}@example.com`,
          studentPhone: `987654330${idx}`,
          college: "Test Institute",
          amount: 0,
          clubSlug: club.slug,
          eventSlug: "waitlist-free-summit",
          joinWaitlist: true,
        }),
      });
      assert.equal(res.status, 201);
      return res.json();
    };

    const w1 = await submitWaitlist(1);
    const w2 = await submitWaitlist(2);
    assert.equal(w1.status, "waitlisted");
    assert.equal(w1.waitlisted, true);
    assert.equal(w1.waitlistPosition, 1);
    assert.equal(w2.status, "waitlisted");
    assert.equal(w2.waitlistPosition, 2);

    detailRes = await fetch(`${baseUrl}/events/waitlist-free-summit?club=${club.slug}`);
    detail = await detailRes.json();
    assert.equal(detail.waitlistedCount, 2);

    // Reject s1 -> w1 must be automatically promoted to approved!
    const rejectRes = await fetch(`${baseUrl}/registrations/${s1.id}/reject`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: "Duplicate entry" }),
    });
    assert.equal(rejectRes.status, 200);
    const rejectData = await rejectRes.json();
    assert.equal(rejectData.promotedCount, 1);
    assert.equal(String(rejectData.promotedRegistrations[0].id), String(w1.id));

    const w1StatusRes = await fetch(`${baseUrl}/registrations/${w1.id}`, {
      headers: { "x-registration-token": w1.accessToken },
    });
    const w1Status = await w1StatusRes.json();
    assert.equal(w1Status.status, "approved");
    assert.ok(w1Status.regNo, "Promoted registration should be assigned a regNo");
    assert.ok(w1Status.promotedAt, "Promoted registration should record promotedAt");

    // Participant s2 self-cancels -> w2 must be automatically promoted to approved!
    const selfCancelRes = await fetch(`${baseUrl}/registrations/${s2.id}/cancel`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-registration-token": s2.accessToken,
      },
      body: JSON.stringify({ reason: "Cannot attend" }),
    });
    assert.equal(selfCancelRes.status, 200);
    const selfCancelData = await selfCancelRes.json();
    assert.equal(selfCancelData.status, "cancelled");
    assert.equal(selfCancelData.promotedCount, 1);
    assert.equal(String(selfCancelData.promotedRegistrations[0].id), String(w2.id));

    const w2StatusRes = await fetch(`${baseUrl}/registrations/${w2.id}`, {
      headers: { "x-registration-token": w2.accessToken },
    });
    const w2Status = await w2StatusRes.json();
    assert.equal(w2Status.status, "approved");
    assert.ok(w2Status.regNo);

    // Final event counters: 2 approved, 0 waitlisted
    detailRes = await fetch(`${baseUrl}/events/waitlist-free-summit?club=${club.slug}`);
    detail = await detailRes.json();
    assert.equal(detail.approvedCount, 2);
    assert.equal(detail.waitlistedCount, 0);
    assert.equal(detail.remainingCapacity, 0);
  });

  it("2. Paid waitlist promotion requires Razorpay Checkout and rejects manual payment", async () => {
    const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();

    const paidEvent = await Event.create({
      name: "Paid Cap Event",
      slug: "paid-cap-event",
      date: futureDate,
      fee: 100,
      capacity: 1,
      waitlistEnabled: true,
      club: club._id,
    });

    const manualPaymentRes = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Manual Payment",
        studentEmail: "manual-payment@example.com",
        studentPhone: "9876543499",
        college: "MIT",
        paymentMethod: "manual",
        clubSlug: club.slug,
        eventSlug: paidEvent.slug,
      }),
    });
    assert.equal(manualPaymentRes.status, 400);
    assert.equal((await manualPaymentRes.json()).code, "MANUAL_PAYMENT_DISABLED");

    // Seed a captured payment to occupy the first seat.
    const p1Res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Paid One",
        studentEmail: "paid1@example.com",
        studentPhone: "9876543401",
        college: "MIT",
        amount: 100,
        clubSlug: club.slug,
        eventSlug: paidEvent.slug,
      }),
    });
    const p1 = await p1Res.json();
    assert.equal(p1.status, "pending");
    await Registration.findByIdAndUpdate(p1.id, {
      paymentState: "paid",
      paidAt: new Date(),
    });
    await fetch(`${baseUrl}/registrations/${p1.id}/approve`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    // Paid registration joins the waitlist without creating a payment attempt.
    const p2Res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Paid Waitlist",
        studentEmail: "paid2@example.com",
        studentPhone: "9876543402",
        college: "MIT",
        amount: 100,
        clubSlug: club.slug,
        eventSlug: paidEvent.slug,
      }),
    });
    assert.equal(p2Res.status, 201);
    const p2 = await p2Res.json();
    assert.equal(p2.status, "waitlisted");

    // Admin cancels p1 -> p2 is promoted to needs_correction with its seat HELD.
    const cancelRes = await fetch(`${baseUrl}/registrations/${p1.id}/cancel`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: "Admin cancelled" }),
    });
    assert.equal(cancelRes.status, 200);
    const cancelBody = await cancelRes.json();
    assert.equal(cancelBody.promotedCount, 1);
    assert.equal(cancelBody.promotedRegistrations[0].status, "needs_correction");
    const promotedRegistration = await Registration.findById(p2.id);
    assert.match(promotedRegistration.correctionNote, /Razorpay Checkout/);
    assert.ok(
      promotedRegistration.seatReservedAt,
      "Promoted paid registration must hold its seat",
    );
    let paidEventState = await Event.findById(paidEvent._id).lean();
    assert.equal(paidEventState.approvedCount, 1, "Held seat counts against capacity");
    assert.equal(paidEventState.waitlistedCount, 0);

    // The removed proof-resubmission endpoint cannot approve p2.
    const resubmitRes = await fetch(`${baseUrl}/registrations/${p2.id}/resubmit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-registration-token": p2.accessToken,
      },
      body: JSON.stringify({
        paymentMethod: "manual",
      }),
    });
    assert.equal(resubmitRes.status, 404);

    // A competing participant cannot take the held seat.
    const p3Res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Replacement Paid Attendee",
        studentEmail: "replacement@example.com",
        studentPhone: "9876543404",
        college: "MIT",
        eventSlug: paidEvent.slug,
        clubSlug: club.slug,
      }),
    });
    const p3 = await p3Res.json();
    assert.equal(p3.status, "waitlisted");

    await Registration.findByIdAndUpdate(p3.id, {
      paymentState: "paid",
      paidAt: new Date(),
    });
    const p3ApproveRes = await fetch(`${baseUrl}/registrations/${p3.id}/approve`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(p3ApproveRes.status, 409, "Held seat must not be overbooked");

    // p2 completes checkout: approval consumes the hold without double counting.
    await Registration.findByIdAndUpdate(p2.id, {
      paymentState: "paid",
      paidAt: new Date(),
    });
    const p2ApproveRes = await fetch(`${baseUrl}/registrations/${p2.id}/approve`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(p2ApproveRes.status, 200);
    paidEventState = await Event.findById(paidEvent._id).lean();
    assert.equal(paidEventState.approvedCount, 1, "Hold must not double-count");
    assert.equal((await Registration.findById(p2.id).lean()).seatReservedAt, null);

    // Disable waitlist and verify new registration is blocked with 409 EVENT_FULL
    await Event.findByIdAndUpdate(paidEvent._id, { waitlistEnabled: false });
    const blockedRes = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Blocked User",
        studentEmail: "blocked@example.com",
        studentPhone: "9876543403",
        college: "MIT",
        amount: 100,
        clubSlug: club.slug,
        eventSlug: paidEvent.slug,
      }),
    });
    assert.equal(blockedRes.status, 409);
    const blockedBody = await blockedRes.json();
    assert.equal(blockedBody.code, "EVENT_FULL");
  });

  it("3. Admin capacity override requires reason, records audit history, auto-promotes waitlist, and handles downward overrides", async () => {
    const futureDate = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString();

    const evCreateRes = await fetch(`${baseUrl}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: "Override Arena",
        slug: "override-arena",
        date: futureDate,
        fee: 0,
        capacity: 1,
      }),
    });
    const ev = await evCreateRes.json();

    // Fill initial capacity=1 and add 2 waitlisted
    const r1 = await (
      await fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: "Arena 1",
          studentEmail: "arena1@example.com",
          clubSlug: club.slug,
          eventSlug: ev.slug,
        }),
      })
    ).json();
    await fetch(`${baseUrl}/registrations/${r1.id}/approve`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    const w1 = await (
      await fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: "Arena Wait 1",
          studentEmail: "arenaw1@example.com",
          clubSlug: club.slug,
          eventSlug: ev.slug,
        }),
      })
    ).json();
    const w2 = await (
      await fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: "Arena Wait 2",
          studentEmail: "arenaw2@example.com",
          clubSlug: club.slug,
          eventSlug: ev.slug,
        }),
      })
    ).json();
    assert.equal(w1.status, "waitlisted");
    assert.equal(w2.status, "waitlisted");

    // Missing reason rejected with 400
    const missingReasonRes = await fetch(`${baseUrl}/events/${ev._id}/capacity`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ capacity: 3, reason: "" }),
    });
    assert.equal(missingReasonRes.status, 400);

    // Upward override from 1 -> 3 auto-promotes both w1 and w2
    const upOverrideRes = await fetch(`${baseUrl}/events/${ev._id}/capacity`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        capacity: 3,
        reason: "Expanded to Main Auditorium (+2 seats)",
        override: true,
        promoteWaitlist: true,
      }),
    });
    assert.equal(upOverrideRes.status, 200);
    const upOverrideBody = await upOverrideRes.json();
    assert.equal(upOverrideBody.promotedCount, 2);
    assert.equal(upOverrideBody.event.capacity, 3);
    assert.equal(upOverrideBody.event.approvedCount, 3);
    assert.equal(upOverrideBody.event.waitlistedCount, 0);

    // Downward override below approvedCount (3 -> 2) allowed with audit reason
    const downOverrideRes = await fetch(`${baseUrl}/events/${ev._id}/capacity`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        capacity: 2,
        reason: "Safety cap adjustment",
        override: true,
      }),
    });
    assert.equal(downOverrideRes.status, 200);
    const downOverrideBody = await downOverrideRes.json();
    assert.equal(downOverrideBody.event.capacity, 2);
    assert.equal(downOverrideBody.event.approvedCount, 3);
    assert.equal(downOverrideBody.event.isFull, true);
    assert.equal(downOverrideBody.event.remainingCapacity, 0);

    // Fetch capacity audit history
    const historyRes = await fetch(`${baseUrl}/events/${ev._id}/capacity-history`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(historyRes.status, 200);
    const historyBody = await historyRes.json();
    assert.equal(historyBody.capacityHistory.length, 3); // created, upward override, downward override
    assert.equal(historyBody.capacityHistory[0].action, "capacity_override");
    assert.equal(historyBody.capacityHistory[0].previousCapacity, 3);
    assert.equal(historyBody.capacityHistory[0].newCapacity, 2);
    assert.equal(historyBody.capacityHistory[0].approvedCountAtChange, 3);
    assert.equal(historyBody.capacityHistory[0].reason, "Safety cap adjustment");
    assert.equal(historyBody.capacityHistory[0].isOverride, true);
  });

  it("4. PUT capacity increase and reopen promote the waitlist inside the transaction", async () => {
    const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const submit = (slug, email) =>
      fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: email.split("@")[0],
          studentEmail: email,
          studentPhone: "9876543299",
          college: "MIT",
          clubSlug: club.slug,
          eventSlug: slug,
        }),
      }).then((res) => res.json());

    // PUT capacity 1 -> 3 with two waitlisted participants
    const putEvent = await Event.create({
      name: "Promote On Put",
      slug: "promote-on-put",
      club: club._id,
      date: futureDate,
      fee: 0,
      capacity: 1,
      status: "open",
    });
    const first = await submit(putEvent.slug, "put-first@example.com");
    assert.equal(first.status, "approved");
    const waitOne = await submit(putEvent.slug, "put-wait-1@example.com");
    const waitTwo = await submit(putEvent.slug, "put-wait-2@example.com");
    assert.equal(waitOne.status, "waitlisted");
    assert.equal(waitTwo.status, "waitlisted");

    const putRes = await fetch(`${baseUrl}/events/${putEvent._id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ capacity: 3 }),
    });
    assert.equal(putRes.status, 200);
    const putBody = await putRes.json();
    assert.equal(putBody.promotedCount, 2);
    const putEventAfter = await Event.findById(putEvent._id).lean();
    assert.equal(putEventAfter.approvedCount, 3);
    assert.equal(putEventAfter.waitlistedCount, 0);

    // Reopen also promotes when a seat is free
    const reopenEvent = await Event.create({
      name: "Reopen Promote",
      slug: "reopen-promote",
      club: club._id,
      date: futureDate,
      fee: 0,
      capacity: 2,
      approvedCount: 1,
      waitlistedCount: 1,
      status: "closed",
    });
    await Registration.create({
      studentName: "Reopen Wait",
      studentEmail: "reopen-wait@example.com",
      event: reopenEvent._id,
      club: club._id,
      status: "waitlisted",
      waitlistedAt: new Date(),
      paymentState: "not_required",
    });

    const reopenRes = await fetch(`${baseUrl}/events/${reopenEvent._id}/reopen`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(reopenRes.status, 200);
    assert.equal((await reopenRes.json()).promotedCount, 1);
    const reopenAfter = await Event.findById(reopenEvent._id).lean();
    assert.equal(reopenAfter.approvedCount, 2);
    assert.equal(reopenAfter.waitlistedCount, 0);
  });

  it("5. Blocks manual and automatic waitlist promotion when lifecycle/window is ineligible", async () => {
    const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const cases = [
      {
        name: "closed event",
        slug: "promo-block-closed",
        eventPatch: { status: "closed", date: futureDate },
        expectedStatus: 422,
        expectedCode: "EVENT_CLOSED",
      },
      {
        name: "completed event",
        slug: "promo-block-completed",
        eventPatch: { status: "completed", date: futureDate },
        expectedStatus: 422,
        expectedCode: "EVENT_EXPIRED",
      },
      {
        name: "expired event",
        slug: "promo-block-expired",
        eventPatch: { status: "open", date: pastDate },
        expectedStatus: 409,
        expectedCode: "EVENT_EXPIRED",
      },
      {
        name: "before registration opening time",
        slug: "promo-block-not-open",
        eventPatch: {
          status: "open",
          date: futureDate,
          registrationOpensAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
        expectedStatus: 409,
        expectedCode: "EVENT_NOT_OPEN",
      },
      {
        name: "past registration deadline",
        slug: "promo-block-deadline",
        eventPatch: {
          status: "open",
          date: futureDate,
          registrationDeadline: new Date(Date.now() - 60 * 60 * 1000),
        },
        expectedStatus: 409,
        expectedCode: "EVENT_CLOSED",
      },
    ];

    for (const tc of cases) {
      const ev = await Event.create({
        name: `Block ${tc.name}`,
        slug: tc.slug,
        club: club._id,
        fee: 0,
        capacity: 2,
        approvedCount: 1,
        waitlistedCount: 1,
        ...tc.eventPatch,
      });

      const approvedReg = await Registration.create({
        studentName: "Approved Holder",
        studentEmail: `approved-${tc.slug}@example.com`,
        event: ev._id,
        club: club._id,
        status: "approved",
        paymentState: "not_required",
      });

      const waitlistedReg = await Registration.create({
        studentName: "Waitlisted Candidate",
        studentEmail: `wait-${tc.slug}@example.com`,
        event: ev._id,
        club: club._id,
        status: "waitlisted",
        waitlistedAt: new Date(),
        paymentState: "not_required",
      });

      // Manual promote (POST) rejected without touching counters or status
      const promoteRes = await fetch(`${baseUrl}/registrations/${waitlistedReg._id}/promote`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(promoteRes.status, tc.expectedStatus, `${tc.name}: POST promote status`);
      const promoteBody = await promoteRes.json();
      assert.equal(promoteBody.code, tc.expectedCode, `${tc.name}: POST promote code`);

      // Approve route on waitlisted registration also rejected
      const approveRes = await fetch(`${baseUrl}/registrations/${waitlistedReg._id}/approve`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(approveRes.status, tc.expectedStatus, `${tc.name}: PATCH approve status`);
      assert.equal((await approveRes.json()).code, tc.expectedCode, `${tc.name}: PATCH approve code`);

      // Bulk approve on waitlisted registration reports lifecycle error without mutation
      const bulkRes = await fetch(`${baseUrl}/registrations/bulk-approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ ids: [waitlistedReg._id.toString()] }),
      });
      assert.equal(bulkRes.status, 200, `${tc.name}: bulk-approve response status`);
      const bulkBody = await bulkRes.json();
      assert.equal(bulkBody.processed, 0, `${tc.name}: bulk-approve must not process`);
      assert.equal(bulkBody.failed, 1, `${tc.name}: bulk-approve must report failure`);
      assert.equal(bulkBody.errors[0].code, tc.expectedCode, `${tc.name}: bulk-approve error code`);

      let evAfter = await Event.findById(ev._id).lean();
      assert.equal(evAfter.approvedCount, 1, `${tc.name}: approvedCount unchanged after manual attempts`);
      assert.equal(evAfter.waitlistedCount, 1, `${tc.name}: waitlistedCount unchanged after manual attempts`);
      assert.equal(
        (await Registration.findById(waitlistedReg._id).lean()).status,
        "waitlisted",
        `${tc.name}: waitlisted status unchanged after manual attempts`,
      );

      // Automatic promotion via reject must skip without promoting or altering waitlist counter
      const rejectRes = await fetch(`${baseUrl}/registrations/${approvedReg._id}/reject`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ reason: "Seat released" }),
      });
      assert.equal(rejectRes.status, 200, `${tc.name}: reject succeeds`);
      const rejectBody = await rejectRes.json();
      assert.equal(rejectBody.promotedCount, 0, `${tc.name}: auto-promotion skipped on reject`);

      evAfter = await Event.findById(ev._id).lean();
      assert.equal(evAfter.approvedCount, 0, `${tc.name}: approved seat released`);
      assert.equal(evAfter.waitlistedCount, 1, `${tc.name}: waitlistedCount unchanged after skipped auto-promotion`);
      assert.equal(
        (await Registration.findById(waitlistedReg._id).lean()).status,
        "waitlisted",
        `${tc.name}: waitlisted status unchanged after skipped auto-promotion`,
      );

      // Capacity override with promoteWaitlist=true must also skip promotion
      const capOverrideRes = await fetch(`${baseUrl}/events/${ev._id}/capacity`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          capacity: 5,
          reason: "Capacity bump on ineligible event",
          override: true,
          promoteWaitlist: true,
        }),
      });
      assert.equal(capOverrideRes.status, 200, `${tc.name}: PATCH capacity succeeds`);
      const capOverrideBody = await capOverrideRes.json();
      assert.equal(capOverrideBody.promotedCount, 0, `${tc.name}: PATCH capacity skips promotion`);

      evAfter = await Event.findById(ev._id).lean();
      assert.equal(evAfter.approvedCount, 0, `${tc.name}: approvedCount unchanged after PATCH capacity`);
      assert.equal(evAfter.waitlistedCount, 1, `${tc.name}: waitlistedCount unchanged after PATCH capacity`);

      // PUT capacity increase must also skip promotion
      const putCapRes = await fetch(`${baseUrl}/events/${ev._id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ capacity: 6 }),
      });
      assert.equal(putCapRes.status, 200, `${tc.name}: PUT capacity succeeds`);
      const putCapBody = await putCapRes.json();
      assert.equal(putCapBody.promotedCount, 0, `${tc.name}: PUT capacity skips promotion`);

      evAfter = await Event.findById(ev._id).lean();
      assert.equal(evAfter.approvedCount, 0, `${tc.name}: approvedCount unchanged after PUT capacity`);
      assert.equal(evAfter.waitlistedCount, 1, `${tc.name}: waitlistedCount unchanged after PUT capacity`);
      assert.equal(
        (await Registration.findById(waitlistedReg._id).lean()).status,
        "waitlisted",
        `${tc.name}: waitlisted status unchanged after capacity updates`,
      );
    }

    // Queue response includes lifecycle metadata for the admin review queue UI
    const queueRes = await fetch(`${baseUrl}/registrations/queue/pending?status=waitlisted`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(queueRes.status, 200);
    const queueBody = await queueRes.json();
    const closedItem = queueBody.items.find((item) => item.event?.slug === "promo-block-closed");
    assert.ok(closedItem, "Closed event waitlisted item present in queue");
    assert.equal(closedItem.event.status, "closed");
    assert.ok(closedItem.event.date);
  });

  it("6. Date-only event remains eligible for waitlist promotion through the end of its configured UTC day", async () => {
    const todayUtcDateOnly = new Date().toISOString().slice(0, 10);

    const createRes = await fetch(`${baseUrl}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: "Date-Only Same Day Event",
        slug: "date-only-same-day",
        date: todayUtcDateOnly,
        registrationDeadline: todayUtcDateOnly,
        fee: 0,
        capacity: 1,
        status: "open",
      }),
    });
    assert.equal(createRes.status, 201);
    const ev = await createRes.json();
    assert.equal(
      new Date(ev.date).toISOString(),
      `${todayUtcDateOnly}T23:59:59.999Z`,
    );

    const holder = await Registration.create({
      studentName: "Day Holder",
      studentEmail: "day-holder@example.com",
      event: ev._id,
      club: club._id,
      status: "approved",
      paymentState: "not_required",
    });
    const waitlisted = await Registration.create({
      studentName: "Day Waitlisted",
      studentEmail: "day-waitlisted@example.com",
      event: ev._id,
      club: club._id,
      status: "waitlisted",
      waitlistedAt: new Date(),
      paymentState: "not_required",
    });
    await Event.findByIdAndUpdate(ev._id, {
      approvedCount: 1,
      waitlistedCount: 1,
    });

    // Rejecting the approved holder auto-promotes the waitlisted attendee on the same UTC day
    const rejectRes = await fetch(`${baseUrl}/registrations/${holder._id}/reject`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: "Withdrew" }),
    });
    assert.equal(rejectRes.status, 200);
    const rejectBody = await rejectRes.json();
    assert.equal(rejectBody.promotedCount, 1);
    assert.equal(String(rejectBody.promotedRegistrations[0].id), String(waitlisted._id));

    // Manual promotion also succeeds on a date-only event with an open seat
    const waitlistedTwo = await Registration.create({
      studentName: "Day Waitlisted Two",
      studentEmail: "day-waitlisted-2@example.com",
      event: ev._id,
      club: club._id,
      status: "waitlisted",
      waitlistedAt: new Date(),
      paymentState: "not_required",
    });
    await Event.findByIdAndUpdate(ev._id, {
      capacity: 2,
      waitlistedCount: 1,
    });

    const promoteRes = await fetch(`${baseUrl}/registrations/${waitlistedTwo._id}/promote`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(promoteRes.status, 200);
    const evAfter = await Event.findById(ev._id).lean();
    assert.equal(evAfter.approvedCount, 2);
    assert.equal(evAfter.waitlistedCount, 0);
  });
});
