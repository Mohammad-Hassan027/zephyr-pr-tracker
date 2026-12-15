import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import { createSessionToken } from "../utils/auth.js";
import errorHandler from "../middleware/errorHandler.js";
import registrationRoutes from "../routes/registrations.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import PRMember from "../models/PRMember.js";
import Registration from "../models/Registration.js";
import Counter from "../models/Counter.js";
import { hashRegistrationAccessToken } from "../utils/registration-access.js";

test("Workflow Audit Log & Audit CSV Export Integration Suite", async (t) => {
  await setupTestDb();

  await Club.deleteMany({});
  await Event.deleteMany({});
  await PRMember.deleteMany({});
  await Registration.deleteMany({});
  await Counter.deleteMany({});

  const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

  const clubA = await Club.create({
    name: "Audit Alpha Club",
    slug: "audit-alpha",
    email: "alpha-audit@example.com",
    passwordHash: "$2a$10$hashedpw",
    status: "approved",
  });

  const clubB = await Club.create({
    name: "Audit Beta Club",
    slug: "audit-beta",
    email: "beta-audit@example.com",
    passwordHash: "$2a$10$hashedpw",
    status: "approved",
  });

  const eventA1 = await Event.create({
    name: "Alpha Hackathon",
    slug: "alpha-hackathon",
    fee: 100,
    capacity: 1,
    approvedCount: 0,
    waitlistEnabled: true,
    date: futureDate,
    status: "open",
    club: clubA._id,
  });

  const eventA2 = await Event.create({
    name: "Alpha Workshop",
    slug: "alpha-workshop",
    fee: 0,
    capacity: 20,
    date: futureDate,
    status: "open",
    club: clubA._id,
  });

  const eventB1 = await Event.create({
    name: "Beta Secret Conf",
    slug: "beta-secret-conf",
    fee: 500,
    capacity: 10,
    date: futureDate,
    status: "open",
    club: clubB._id,
  });

  const prMemberA = await PRMember.create({
    name: "Reviewer One",
    code: "REV001",
    passwordHash: "$2a$10$hashedpw",
    club: clubA._id,
  });

  const clubAToken = createSessionToken({
    role: "club",
    clubId: String(clubA._id),
    clubSlug: clubA.slug,
  });

  const clubBToken = createSessionToken({
    role: "club",
    clubId: String(clubB._id),
    clubSlug: clubB.slug,
  });

  const prMemberToken = createSessionToken({
    role: "pr",
    clubId: String(clubA._id),
    clubSlug: clubA.slug,
    code: prMemberA.code,
  });

  const app = express();
  app.use(express.json());
  app.use("/api/registrations", registrationRoutes);
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/registrations`;

  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await teardownTestDb();
  });

  const clubAHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${clubAToken}`,
  };

  // Seed multi-step workflow histories through real endpoints so every workflow event is tested
  // 1. Reg 1 (eventA1): submit -> request correction -> resubmit -> approve -> check-in -> check-in override
  const create1Res = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      studentName: "Aarav Mehta",
      studentEmail: "aarav.audit@example.com",
      studentPhone: "9876543210",
      college: "Audit Tech",
      amount: 100,
      utr: "UTR100OLD",
      clubSlug: clubA.slug,
      eventSlug: eventA1.slug,
      referralCode: prMemberA.code,
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/zephyr-payments/a1.png",
      paymentScreenshotPublicId: "zephyr-payments/a1",
    }),
  });
  assert.equal(create1Res.status, 201);
  const reg1 = await create1Res.json();
  assert.ok(reg1.accessToken);

  const corrRes = await fetch(`${baseUrl}/${reg1.id}/request-correction`, {
    method: "PATCH",
    headers: clubAHeaders,
    body: JSON.stringify({ correctionNote: "UTR unclear, please update" }),
  });
  assert.equal(corrRes.status, 200);

  const resubmitRes = await fetch(`${baseUrl}/${reg1.id}/resubmit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-registration-token": reg1.accessToken,
    },
    body: JSON.stringify({
      utr: "UTR100NEW",
      amount: 100,
    }),
  });
  assert.equal(resubmitRes.status, 200);

  const approve1Res = await fetch(`${baseUrl}/${reg1.id}/approve`, {
    method: "PATCH",
    headers: clubAHeaders,
  });
  assert.equal(approve1Res.status, 200);
  const approved1 = await approve1Res.json();

  const checkInRes = await fetch(`${baseUrl}/check-in/confirm`, {
    method: "POST",
    headers: clubAHeaders,
    body: JSON.stringify({
      registrationId: reg1.id,
      source: "manual",
      notes: "Verified at main gate",
    }),
  });
  assert.equal(checkInRes.status, 200);

  const overrideRes = await fetch(`${baseUrl}/check-in/confirm`, {
    method: "POST",
    headers: clubAHeaders,
    body: JSON.stringify({
      registrationId: reg1.id,
      overrideDuplicate: true,
      notes: "Re-entry permitted by admin",
    }),
  });
  assert.equal(overrideRes.status, 200);

  // 2. Reg 2 (eventA1, now full): waitlist -> manual promote
  const create2Res = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      studentName: "Diya Sharma",
      studentEmail: "diya.audit@example.com",
      studentPhone: "9876543211",
      college: "Audit Tech",
      amount: 100,
      clubSlug: clubA.slug,
      eventSlug: eventA1.slug,
      joinWaitlist: true,
    }),
  });
  assert.equal(create2Res.status, 201);
  const reg2 = await create2Res.json();
  assert.equal(reg2.status, "waitlisted");

  // Bump capacity to 2 so reg2 can be promoted
  await Event.findByIdAndUpdate(eventA1._id, { capacity: 2 });
  const promoteRes = await fetch(`${baseUrl}/${reg2.id}/promote`, {
    method: "POST",
    headers: clubAHeaders,
  });
  assert.equal(promoteRes.status, 200);

  // 3. Reg 3 (eventA2): suspicious duplicate -> resolve duplicate -> reject
  const create3Res = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      studentName: "=cmd|'formula'!A0",
      studentEmail: "dup.audit@example.com",
      studentPhone: "9876543212",
      college: "@FormulaCollege",
      amount: 0,
      clubSlug: clubA.slug,
      eventSlug: eventA2.slug,
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/zephyr-payments/a3.png",
      paymentScreenshotPublicId: "zephyr-payments/a3",
    }),
  });
  assert.equal(create3Res.status, 201);
  const reg3 = await create3Res.json();

  await Registration.findByIdAndUpdate(reg3.id, {
    "suspicionFlags.isSuspicious": true,
    "suspicionFlags.signals": [
      { signal: "SAME_EMAIL_SAME_EVENT", reason: "Simulated duplicate signal" },
    ],
  });

  const resolveDupRes = await fetch(`${baseUrl}/${reg3.id}/resolve-duplicate`, {
    method: "PATCH",
    headers: clubAHeaders,
    body: JSON.stringify({
      action: "mark_legitimate",
      notes: "Confirmed distinct sibling registration",
    }),
  });
  assert.equal(resolveDupRes.status, 200);

  // 4. Club B registration with accessTokenHash (must NEVER leak to Club A)
  const secretTokenHash = hashRegistrationAccessToken("super-secret-club-b-token");
  await Registration.create({
    studentName: "Club B Hidden Student",
    studentEmail: "secret.b@example.com",
    amount: 500,
    event: eventB1._id,
    club: clubB._id,
    status: "approved",
    regNo: "REG-B999",
    accessTokenHash: secretTokenHash,
    history: [
      {
        action: "submitted",
        status: "pending",
        performedBy: "contributor",
        note: "Club B secret note",
        timestamp: new Date(),
      },
      {
        action: "approved",
        status: "approved",
        performedBy: "clubBAdmin",
        note: "Club B approved",
        timestamp: new Date(),
      },
    ],
  });

  await t.test("1. Role authorization: unauthenticated -> 401, PR member -> 403", async () => {
    const unauthAudit = await fetch(`${baseUrl}/audit`);
    assert.equal(unauthAudit.status, 401);

    const prAudit = await fetch(`${baseUrl}/audit`, {
      headers: { Authorization: `Bearer ${prMemberToken}` },
    });
    assert.equal(prAudit.status, 403);

    const prAuditExport = await fetch(`${baseUrl}/audit/export`, {
      headers: { Authorization: `Bearer ${prMemberToken}` },
    });
    assert.equal(prAuditExport.status, 403);

    const prTypeAuditExport = await fetch(`${baseUrl}/export?type=audit`, {
      headers: { Authorization: `Bearer ${prMemberToken}` },
    });
    assert.equal(prTypeAuditExport.status, 403);
  });

  await t.test("2. Flattened audit query returns all workflow events without leaking sensitive tokens", async () => {
    const res = await fetch(`${baseUrl}/audit?limit=50`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.ok(Array.isArray(body.items));
    assert.ok(body.pagination.total >= 10);

    const actions = new Set(body.items.map((item) => item.action));
    for (const expected of [
      "submitted",
      "requested_correction",
      "resubmitted",
      "approved",
      "check_in",
      "check_in_override",
      "waitlisted",
      "waitlist_promoted",
      "duplicate_flag_resolved",
    ]) {
      assert.ok(actions.has(expected), `Audit log must contain action '${expected}'`);
    }

    // Verify required event-level fields and absence of sensitive fields
    const resubmitEvent = body.items.find((item) => item.action === "resubmitted");
    assert.ok(resubmitEvent);
    assert.ok(resubmitEvent.auditEventId);
    assert.equal(resubmitEvent.registrationId, reg1.id);
    assert.equal(resubmitEvent.regNo, approved1.regNo);
    assert.equal(resubmitEvent.studentName, "Aarav Mehta");
    assert.equal(resubmitEvent.event?.slug, eventA1.slug);
    assert.equal(resubmitEvent.registrationStatus, "approved");
    assert.equal(resubmitEvent.actor, "contributor");
    assert.deepEqual(resubmitEvent.changes?.utr, { from: "UTR100OLD", to: "UTR100NEW" });

    // Sensitive tokens must never appear in response payload
    const rawJson = JSON.stringify(body);
    assert.equal(rawJson.includes("accessTokenHash"), false);
    assert.equal(rawJson.includes(reg1.accessToken), false);
    assert.equal(rawJson.includes(secretTokenHash), false);
    assert.equal(rawJson.includes("Club B Hidden Student"), false);
  });

  await t.test("3. Tenant isolation: Club A cannot query Club B audit events or filter by Club B event", async () => {
    const crossEventRes = await fetch(`${baseUrl}/audit?event=${eventB1.slug}`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    assert.equal(crossEventRes.status, 200);
    const crossEventBody = await crossEventRes.json();
    assert.equal(crossEventBody.items.length, 0);
    assert.equal(crossEventBody.pagination.total, 0);

    const clubBRes = await fetch(`${baseUrl}/audit`, {
      headers: { Authorization: `Bearer ${clubBToken}` },
    });
    assert.equal(clubBRes.status, 200);
    const clubBBody = await clubBRes.json();
    assert.equal(clubBBody.items.length, 2);
    assert.ok(clubBBody.items.every((item) => item.studentName === "Club B Hidden Student"));
    assert.equal(JSON.stringify(clubBBody).includes(secretTokenHash), false);
  });

  await t.test("4. Action, event, actor, status, search, date-range filters & pagination", async () => {
    // Action filter
    const corrFilterRes = await fetch(`${baseUrl}/audit?action=requested_correction`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    const corrFilterBody = await corrFilterRes.json();
    assert.equal(corrFilterBody.items.length, 1);
    assert.equal(corrFilterBody.items[0].action, "requested_correction");

    // Check-in override filter
    const overrideFilterRes = await fetch(`${baseUrl}/audit?action=check_in_override`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    const overrideFilterBody = await overrideFilterRes.json();
    assert.equal(overrideFilterBody.items.length, 1);
    assert.equal(overrideFilterBody.items[0].note, "Re-entry permitted by admin");

    // Combined filters: event + status + actor + search
    const combinedRes = await fetch(
      `${baseUrl}/audit?event=${eventA1.slug}&status=approved&actor=admin&search=${encodeURIComponent(approved1.regNo)}`,
      { headers: { Authorization: `Bearer ${clubAToken}` } },
    );
    const combinedBody = await combinedRes.json();
    assert.ok(combinedBody.items.length >= 3);
    assert.ok(
      combinedBody.items.every(
        (item) =>
          item.event?.slug === eventA1.slug &&
          item.registrationStatus === "approved" &&
          item.regNo === approved1.regNo,
      ),
    );

    // Date range filter (future year returns 0)
    const emptyDateRes = await fetch(`${baseUrl}/audit?from=2099-01-01&to=2099-12-31`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    const emptyDateBody = await emptyDateRes.json();
    assert.equal(emptyDateBody.items.length, 0);

    // Pagination page=1, limit=3 vs page=2, limit=3
    const page1Res = await fetch(`${baseUrl}/audit?page=1&limit=3`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    const page1Body = await page1Res.json();
    assert.equal(page1Body.items.length, 3);
    assert.equal(page1Body.pagination.page, 1);
    assert.equal(page1Body.pagination.hasNextPage, true);
    assert.equal(page1Body.pagination.hasPrevPage, false);

    const page2Res = await fetch(`${baseUrl}/audit?page=2&limit=3`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    const page2Body = await page2Res.json();
    assert.equal(page2Body.items.length, 3);
    assert.equal(page2Body.pagination.page, 2);
    assert.equal(page2Body.pagination.hasPrevPage, true);

    const page1Ids = new Set(page1Body.items.map((i) => i.auditEventId));
    for (const p2Item of page2Body.items) {
      assert.equal(page1Ids.has(p2Item.auditEventId), false, "Pages must not overlap");
    }
  });

  await t.test("5. Audit CSV export supports filters, formula escaping, and tenant isolation", async () => {
    const csvRes = await fetch(`${baseUrl}/audit/export?event=${eventA2.slug}`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    assert.equal(csvRes.status, 200);
    assert.equal(csvRes.headers.get("content-type"), "text/csv; charset=utf-8");
    const csvText = await csvRes.text();

    assert.ok(csvText.includes('"Audit Event ID","Timestamp","Action","Registration ID"'));
    assert.ok(csvText.includes("duplicate_flag_resolved"));
    assert.ok(csvText.includes(`"'=cmd|'formula'!A0"`), "CSV formula injection must be neutralized");
    assert.ok(csvText.includes(`"'@FormulaCollege"`), "CSV formula injection on college must be neutralized");
    assert.equal(csvText.includes("Club B Hidden Student"), false);
    assert.equal(csvText.includes(secretTokenHash), false);

    // Cross-club tampering blocked
    const tamperRes = await fetch(`${baseUrl}/audit/export?club=${clubB._id}`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    assert.equal(tamperRes.status, 403);
  });
});
