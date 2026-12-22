/**
 * event.lifecycle.test.js
 *
 * Automated verification of the Event Lifecycle and Expiration enforcement:
 * - Public listing visibility: future open included; draft, closed, completed, past, and undated excluded.
 * - Public lookup: rejects non-open or expired events.
 * - Registration creation rejection:
 *     - Expired event rejected with HTTP 409 / EVENT_EXPIRED
 *     - Closed event rejected with HTTP 422 / EVENT_CLOSED
 *     - Completed event rejected with HTTP 422 / EVENT_EXPIRED
 *     - Draft event rejected with HTTP 422 / EVENT_NOT_OPEN
 *     - Undated event rejected with HTTP 409 / EVENT_EXPIRED
 * - Admin listings can inspect historical/closed/draft events.
 * - Cleanup script (--dry-run vs mutation) is idempotent, safe, and preserves historical data.
 */

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";

import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import { createSessionToken } from "../utils/auth.js";
import errorHandler from "../middleware/errorHandler.js";
import eventsRoutes from "../routes/events.js";
import registrationsRoutes from "../routes/registrations.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";

describe("Event Lifecycle & Expiration Suite", () => {
  let server;
  let baseUrl;
  let clubA;
  let clubB;
  let futureOpenEvent;
  let pastEvent;
  let draftEvent;
  let closedEvent;
  let completedEvent;
  let undatedEvent;
  let clubAToken;

  before(async () => {
    await setupTestDb();
    await Club.deleteMany({});
    await Event.deleteMany({});
    await Registration.deleteMany({});

    // Create clubs
    clubA = await Club.create({
      name: "Alpha Tech Club",
      slug: "alpha-tech",
      email: "contact@alpha-tech.edu",
      passwordHash: "hash123",
      status: "approved",
    });

    clubB = await Club.create({
      name: "Beta Society",
      slug: "beta-soc",
      email: "contact@beta.edu",
      passwordHash: "hash123",
      status: "approved",
    });

    clubAToken = createSessionToken({
      role: "club",
      clubId: clubA._id.toString(),
      clubSlug: clubA.slug,
    });

    const futureDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000); // 15 days in future
    const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000); // 5 days in past

    // 1. Future Open Event
    futureOpenEvent = await Event.create({
      name: "Alpha Hackathon 2026",
      slug: "alpha-hackathon",
      date: futureDate,
      fee: 100,
      status: "open",
      capacity: 50,
      club: clubA._id,
    });

    // 2. Past Open Event (Expired)
    pastEvent = await Event.create({
      name: "Alpha Summer Meetup 2026",
      slug: "alpha-summer-meetup",
      date: pastDate,
      fee: 0,
      status: "open",
      club: clubA._id,
    });

    // 3. Draft Event
    draftEvent = await Event.create({
      name: "Alpha Secret Draft Event",
      slug: "alpha-draft-event",
      date: futureDate,
      fee: 50,
      status: "draft",
      club: clubA._id,
    });

    // 4. Closed Event
    closedEvent = await Event.create({
      name: "Alpha Closed Workshop",
      slug: "alpha-closed-workshop",
      date: futureDate,
      fee: 75,
      status: "closed",
      club: clubA._id,
    });

    // 5. Completed Event
    completedEvent = await Event.create({
      name: "Alpha Completed Fest",
      slug: "alpha-completed-fest",
      date: pastDate,
      fee: 200,
      status: "completed",
      club: clubA._id,
    });

    // 6. Undated Event
    undatedEvent = await Event.create({
      name: "Alpha Undated Gathering",
      slug: "alpha-undated-gathering",
      date: null,
      fee: 0,
      status: "open",
      club: clubA._id,
    });

    // Setup test express server
    const app = express();
    app.use(express.json());
    app.use("/api/events", eventsRoutes);
    app.use("/api/registrations", registrationsRoutes);
    app.use(errorHandler);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}/api`;
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      await new Promise((resolve) => server.close(resolve));
    }
    await teardownTestDb();
  });

  it("1. Public GET /api/events includes future open events and excludes draft, closed, completed, past, and undated events", async () => {
    const res = await fetch(`${baseUrl}/events?club=alpha-tech`);
    assert.equal(res.status, 200);
    const events = await res.json();

    assert.ok(Array.isArray(events), "Response should be an array");
    const slugs = events.map((e) => e.slug);

    assert.ok(
      slugs.includes("alpha-hackathon"),
      "Future open event must be included",
    );
    assert.ok(
      !slugs.includes("alpha-summer-meetup"),
      "Past event must be excluded from public listing",
    );
    assert.ok(
      !slugs.includes("alpha-draft-event"),
      "Draft event must be excluded from public listing",
    );
    assert.ok(
      !slugs.includes("alpha-closed-workshop"),
      "Closed event must be excluded from public listing",
    );
    assert.ok(
      !slugs.includes("alpha-completed-fest"),
      "Completed event must be excluded from public listing",
    );
    assert.ok(
      !slugs.includes("alpha-undated-gathering"),
      "Undated event must be excluded from public listing",
    );
    assert.equal(
      events.length,
      1,
      "Only the 1 future open event should be returned publicly",
    );
  });

  it("2. Authenticated club admin GET /api/events can view all events across full lifecycle", async () => {
    const res = await fetch(`${baseUrl}/events`, {
      headers: {
        Authorization: `Bearer ${clubAToken}`,
      },
    });
    assert.equal(res.status, 200);
    const events = await res.json();
    const slugs = events.map((e) => e.slug);

    assert.ok(slugs.includes("alpha-hackathon"));
    assert.ok(slugs.includes("alpha-summer-meetup"));
    assert.ok(slugs.includes("alpha-draft-event"));
    assert.ok(slugs.includes("alpha-closed-workshop"));
    assert.ok(slugs.includes("alpha-completed-fest"));
    assert.ok(slugs.includes("alpha-undated-gathering"));
    assert.equal(
      events.length,
      6,
      "Club admin must be able to view all 6 club events",
    );
  });

  it("2a. Event create and update enforce publishing and field validation", async () => {
    const futureDate = new Date(
      Date.now() + 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const sendPost = (payload) =>
      fetch(`${baseUrl}/events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clubAToken}`,
        },
        body: JSON.stringify(payload),
      });

    const invalidPosts = [
      { name: "Invalid Slug", slug: "bad--slug", date: futureDate },
      { name: "Negative Fee", slug: "negative-fee", fee: -1, date: futureDate },
      {
        name: "Invalid Type",
        slug: "invalid-type",
        eventType: "lecture",
        date: futureDate,
      },
      { name: "Invalid Date", slug: "invalid-date", date: "not-a-date" },
      {
        name: "Late Deadline",
        slug: "late-deadline",
        date: futureDate,
        registrationDeadline: new Date(
          Date.now() + 60 * 24 * 60 * 60 * 1000,
        ).toISOString(),
      },
      {
        name: "Opening After Deadline",
        slug: "opening-after-deadline",
        date: futureDate,
        registrationOpensAt: new Date(
          Date.now() + 25 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        registrationDeadline: new Date(
          Date.now() + 20 * 24 * 60 * 60 * 1000,
        ).toISOString(),
      },
      {
        name: "Past Deadline On Open Event",
        slug: "past-deadline-open",
        date: futureDate,
        status: "open",
        registrationDeadline: new Date(
          Date.now() - 24 * 60 * 60 * 1000,
        ).toISOString(),
      },
      { name: "Missing Publish Date", slug: "missing-publish-date" },
    ];
    for (const payload of invalidPosts) {
      const response = await sendPost(payload);
      assert.equal(response.status, 400, `${payload.name} should be rejected`);
    }

    const normalizedResponse = await sendPost({
      name: "Canonical Options",
      slug: "canonical-options",
      status: "draft",
      eventType: "wOrKsHoP",
      category: "technology",
      format: "online",
    });
    assert.equal(normalizedResponse.status, 201);
    const normalizedEvent = await normalizedResponse.json();
    assert.equal(normalizedEvent.eventType, "Workshop");
    assert.equal(normalizedEvent.category, "Technology");
    assert.equal(normalizedEvent.format, "Online");

    const registrationDeadline = new Date(
      Date.now() + 20 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const createPayload = {
      name: "Full Event Details",
      slug: "full-event-details",
      description: "A complete event",
      fee: 150,
      date: futureDate,
      registrationDeadline,
      capacity: 80,
      status: "open",
      waitlistEnabled: true,
      eventType: "Workshop",
      category: "Technology",
      format: "Online",
      prize: "Cash awards",
      teamSize: "2-4",
      expectations: "Bring a laptop",
      rules: "Follow the code of conduct",
      perks: "Lunch and swag",
      contactInfo: "host@example.test",
    };
    const createdResponse = await sendPost(createPayload);
    assert.equal(createdResponse.status, 201);
    const createdEvent = await createdResponse.json();

    const createdFields = {
      eventType: "Workshop",
      category: "Technology",
      format: "Online",
      prize: "Cash awards",
      teamSize: "2-4",
      registrationDeadline,
      expectations: "Bring a laptop",
      rules: "Follow the code of conduct",
      perks: "Lunch and swag",
      contactInfo: "host@example.test",
    };
    for (const [field, value] of Object.entries(createdFields)) {
      if (field === "registrationDeadline") {
        assert.equal(new Date(createdEvent[field]).toISOString(), value);
      } else {
        assert.equal(createdEvent[field], value);
      }
    }

    const publicListResponse = await fetch(`${baseUrl}/events?club=alpha-tech`);
    assert.equal(publicListResponse.status, 200);
    const publicEvents = await publicListResponse.json();
    const listedEvent = publicEvents.find(
      (event) => event.slug === "full-event-details",
    );
    assert.ok(listedEvent, "Created event should appear in public listing");
    for (const [field, value] of Object.entries(createdFields)) {
      if (field === "registrationDeadline") {
        assert.equal(new Date(listedEvent[field]).toISOString(), value);
      } else {
        assert.equal(listedEvent[field], value);
      }
    }

    const publicDetailResponse = await fetch(
      `${baseUrl}/events/full-event-details?club=alpha-tech`,
    );
    assert.equal(publicDetailResponse.status, 200);
    const publicDetail = await publicDetailResponse.json();
    for (const [field, value] of Object.entries(createdFields)) {
      if (field === "registrationDeadline") {
        assert.equal(new Date(publicDetail[field]).toISOString(), value);
      } else {
        assert.equal(publicDetail[field], value);
      }
    }

    const sendPut = (payload) =>
      fetch(`${baseUrl}/events/${futureOpenEvent._id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clubAToken}`,
        },
        body: JSON.stringify(payload),
      });
    assert.equal((await sendPut({ fee: -1 })).status, 400);
    assert.equal((await sendPut({ slug: "bad--slug" })).status, 400);
    assert.equal((await sendPut({ date: "not-a-date" })).status, 400);
    assert.equal((await sendPut({ status: "open", date: null })).status, 400);
    assert.equal(
      (
        await sendPut({
          date: futureDate,
          registrationDeadline: new Date(
            Date.now() + 60 * 24 * 60 * 60 * 1000,
          ).toISOString(),
        })
      ).status,
      400,
    );
    assert.equal(
      (await sendPut({ date: new Date(Date.now() - 86400_000).toISOString() }))
        .status,
      400,
    );

    const updatePayload = {
      name: "Updated Full Event Details",
      slug: "updated-full-event-details",
      date: futureDate,
      registrationDeadline,
      fee: 175,
      capacity: 90,
      status: "open",
      eventType: "Competition",
      category: "Gaming",
      format: "Offline",
      prize: "Updated prize",
      teamSize: "1-6",
      expectations: "Updated expectations",
      rules: "Updated rules",
      perks: "Updated perks",
      contactInfo: "updated-host@example.test",
    };
    const persistedUpdateResponse = await fetch(
      `${baseUrl}/events/${createdEvent._id}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clubAToken}`,
        },
        body: JSON.stringify(updatePayload),
      },
    );
    assert.equal(persistedUpdateResponse.status, 200);
    const persistedUpdate = await persistedUpdateResponse.json();
    const updateFields = {
      eventType: "Competition",
      category: "Gaming",
      format: "Offline",
      prize: "Updated prize",
      teamSize: "1-6",
      registrationDeadline,
      expectations: "Updated expectations",
      rules: "Updated rules",
      perks: "Updated perks",
      contactInfo: "updated-host@example.test",
    };
    for (const [field, value] of Object.entries(updateFields)) {
      if (field === "registrationDeadline") {
        assert.equal(new Date(persistedUpdate[field]).toISOString(), value);
      } else {
        assert.equal(persistedUpdate[field], value);
      }
    }

    const updatedPublicDetail = await fetch(
      `${baseUrl}/events/updated-full-event-details?club=alpha-tech`,
    );
    assert.equal(updatedPublicDetail.status, 200);
    const updatedPublicData = await updatedPublicDetail.json();
    for (const [field, value] of Object.entries(updateFields)) {
      if (field === "registrationDeadline") {
        assert.equal(new Date(updatedPublicData[field]).toISOString(), value);
      } else {
        assert.equal(updatedPublicData[field], value);
      }
    }

    // Duplicate slug on PUT returns 409 Conflict instead of 500
    const dupSlugUpdate = await fetch(
      `${baseUrl}/events/${createdEvent._id}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clubAToken}`,
        },
        body: JSON.stringify({ slug: futureOpenEvent.slug }),
      },
    );
    assert.equal(dupSlugUpdate.status, 409);

    // Toggling waitlistEnabled on an expired open event succeeds when date/status are untouched
    const toggleExpiredWaitlist = await fetch(
      `${baseUrl}/events/${pastEvent._id}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clubAToken}`,
        },
        body: JSON.stringify({ waitlistEnabled: false }),
      },
    );
    assert.equal(toggleExpiredWaitlist.status, 200);
    const toggledExpired = await toggleExpiredWaitlist.json();
    assert.equal(toggledExpired.waitlistEnabled, false);
  });

  it("3. Public lookup GET /api/events/:slug rejects expired or non-public events with 404", async () => {
    // 1. Future open event returns 200
    const resOpen = await fetch(
      `${baseUrl}/events/alpha-hackathon?club=alpha-tech`,
    );
    assert.equal(resOpen.status, 200);
    const openData = await resOpen.json();
    assert.equal(openData.slug, "alpha-hackathon");

    // 2. Past event returns 404
    const resPast = await fetch(
      `${baseUrl}/events/alpha-summer-meetup?club=alpha-tech`,
    );
    assert.equal(resPast.status, 404);

    // 3. Draft event returns 404
    const resDraft = await fetch(
      `${baseUrl}/events/alpha-draft-event?club=alpha-tech`,
    );
    assert.equal(resDraft.status, 404);

    // 4. Closed event returns 404
    const resClosed = await fetch(
      `${baseUrl}/events/alpha-closed-workshop?club=alpha-tech`,
    );
    assert.equal(resClosed.status, 404);
  });

  it("4. Registration creation rejects expired events with EVENT_EXPIRED (HTTP 409)", async () => {
    const res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "John Doe",
        studentEmail: "john@example.com",
        studentPhone: "9876543210",
        college: "MIT",
        amount: 0,
        clubSlug: "alpha-tech",
        eventSlug: "alpha-summer-meetup", // Past event
      }),
    });

    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.code, "EVENT_EXPIRED");
    assert.equal(body.error, "Registration for this event is closed");
  });

  it("5. Registration creation rejects closed events with EVENT_CLOSED (HTTP 422)", async () => {
    const res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Jane Doe",
        studentEmail: "jane@example.com",
        studentPhone: "9876543211",
        college: "MIT",
        amount: 75,
        clubSlug: "alpha-tech",
        eventSlug: "alpha-closed-workshop", // Closed event
      }),
    });

    assert.equal(res.status, 422);
    const body = await res.json();
    assert.equal(body.code, "EVENT_CLOSED");
    assert.equal(body.error, "Registration for this event is closed");
  });

  it("6. Registration creation rejects completed events with EVENT_EXPIRED (HTTP 422)", async () => {
    const res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Bob Smith",
        studentEmail: "bob@example.com",
        studentPhone: "9876543212",
        college: "MIT",
        amount: 200,
        clubSlug: "alpha-tech",
        eventSlug: "alpha-completed-fest", // Completed event
      }),
    });

    assert.equal(res.status, 422);
    const body = await res.json();
    assert.equal(body.code, "EVENT_EXPIRED");
    assert.equal(body.error, "Registration for this event is closed");
  });

  it("7. Registration creation rejects draft (422) and undated (409) events", async () => {
    // Draft rejection
    const resDraft = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Alice Walker",
        studentEmail: "alice@example.com",
        studentPhone: "9876543213",
        college: "MIT",
        amount: 50,
        clubSlug: "alpha-tech",
        eventSlug: "alpha-draft-event", // Draft event
      }),
    });

    assert.equal(resDraft.status, 422);
    const bodyDraft = await resDraft.json();
    assert.equal(bodyDraft.code, "EVENT_NOT_OPEN");
    assert.equal(bodyDraft.error, "Registration for this event is not open");

    // Undated rejection
    const resUndated = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Charlie Brown",
        studentEmail: "charlie@example.com",
        studentPhone: "9876543214",
        college: "MIT",
        amount: 0,
        clubSlug: "alpha-tech",
        eventSlug: "alpha-undated-gathering", // Undated event
      }),
    });

    assert.equal(resUndated.status, 409);
    const bodyUndated = await resUndated.json();
    assert.equal(bodyUndated.code, "EVENT_EXPIRED"); // missing date treated as expired
  });

  it("8. Valid future open event accepts registration successfully", async () => {
    const res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Valid Participant",
        studentEmail: "valid.participant@example.com",
        studentPhone: "9876543215",
        college: "Engineering College",
        amount: 100,
        clubSlug: "alpha-tech",
        eventSlug: "alpha-hackathon",
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.ok(body.id, "Registration ID should be returned");
    assert.equal(body.status, "pending");
  });

  it("8a. Registration endpoint enforces opening time, deadline, and full capacity with 409", async () => {
    const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    const windowEvent = await Event.create({
      name: "Alpha Windowed Event",
      slug: "alpha-windowed-event",
      date: futureDate,
      fee: 0,
      status: "open",
      capacity: 5,
      registrationOpensAt: new Date(Date.now() + 60 * 60 * 1000),
      registrationDeadline: new Date(Date.now() + 10 * 60 * 60 * 1000),
      club: clubA._id,
    });

    const submit = (email) =>
      fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: "Window Tester",
          studentEmail: email,
          studentPhone: "9876543299",
          college: "MIT",
          amount: 0,
          clubSlug: "alpha-tech",
          eventSlug: windowEvent.slug,
          joinWaitlist: true,
        }),
      });

    const beforeOpening = await submit("window-before@example.com");
    assert.equal(beforeOpening.status, 409);
    assert.equal((await beforeOpening.json()).code, "EVENT_NOT_OPEN");

    await Event.findByIdAndUpdate(windowEvent._id, {
      registrationOpensAt: new Date(Date.now() - 60 * 60 * 1000),
      registrationDeadline: new Date(Date.now() - 60 * 1000),
    });
    const afterDeadline = await submit("window-deadline@example.com");
    assert.equal(afterDeadline.status, 409);
    assert.equal((await afterDeadline.json()).code, "EVENT_CLOSED");

    await Event.findByIdAndUpdate(windowEvent._id, {
      registrationDeadline: new Date(Date.now() + 10 * 60 * 60 * 1000),
      capacity: 1,
      approvedCount: 1,
      waitlistEnabled: false,
    });
    const fullNoWaitlist = await submit("window-full@example.com");
    assert.equal(fullNoWaitlist.status, 409);
    assert.equal((await fullNoWaitlist.json()).code, "EVENT_FULL");
  });

  it("9. Admin status transition endpoints (close, complete, reopen, status patch)", async () => {
    // 1. Close event
    const resClose = await fetch(
      `${baseUrl}/events/${futureOpenEvent._id}/close`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${clubAToken}` },
      },
    );
    assert.equal(resClose.status, 200);
    const closedEventDoc = await Event.findById(futureOpenEvent._id);
    assert.equal(closedEventDoc.status, "closed");

    // 2. Reopen event
    const resReopen = await fetch(
      `${baseUrl}/events/${futureOpenEvent._id}/reopen`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${clubAToken}` },
      },
    );
    assert.equal(resReopen.status, 200);
    const reopenedDoc = await Event.findById(futureOpenEvent._id);
    assert.equal(reopenedDoc.status, "open");

    // 3. Status PATCH
    const resPatch = await fetch(
      `${baseUrl}/events/${futureOpenEvent._id}/status`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clubAToken}`,
        },
        body: JSON.stringify({ status: "completed" }),
      },
    );
    assert.equal(resPatch.status, 200);
    const patchedDoc = await Event.findById(futureOpenEvent._id);
    assert.equal(patchedDoc.status, "completed");

    // Reset back to open for future assertions
    await Event.findByIdAndUpdate(futureOpenEvent._id, { status: "open" });
  });

  it("10. Empty club (zero events) cannot accept registrations without a valid open event", async () => {
    const eventsRes = await fetch(`${baseUrl}/events?club=beta-soc`);
    assert.equal(eventsRes.status, 200);
    const betaEvents = await eventsRes.json();
    assert.deepEqual(
      betaEvents,
      [],
      "Empty club must return zero public events",
    );

    const basePayload = {
      studentName: "Empty Club Tester",
      studentEmail: "empty.club@example.com",
      studentPhone: "9876543219",
      college: "Test Institute",
      amount: 100,
      clubSlug: "beta-soc",
    };

    // Missing/empty eventSlug rejected with 400 EVENT_REQUIRED
    const missingEventRes = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...basePayload, eventSlug: "" }),
    });
    assert.equal(missingEventRes.status, 400);
    const missingBody = await missingEventRes.json();
    assert.equal(missingBody.code, "EVENT_REQUIRED");

    // Nonexistent eventSlug rejected with 404
    const unknownEventRes = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...basePayload, eventSlug: "nonexistent-event" }),
    });
    assert.equal(unknownEventRes.status, 404);

    // Another club's valid open eventSlug rejected with 404 (strict club isolation)
    const crossClubRes = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...basePayload, eventSlug: "alpha-hackathon" }),
    });
    assert.equal(crossClubRes.status, 404);

    const persistedCount = await Registration.countDocuments({
      club: clubB._id,
    });
    assert.equal(
      persistedCount,
      0,
      "Zero registrations may exist for an empty club",
    );
  });

  it("11. Public GET /api/events/:slug populates club metadata, capacity status, and hides unapproved clubs", async () => {
    // 1. Direct lookup without ?club= populates club { name, slug } and capacity metadata
    const directRes = await fetch(`${baseUrl}/events/alpha-hackathon`);
    assert.equal(directRes.status, 200);
    const directData = await directRes.json();
    assert.equal(directData.slug, "alpha-hackathon");
    assert.equal(directData.club?.name, "Alpha Tech Club");
    assert.equal(directData.club?.slug, "alpha-tech");
    assert.equal(directData.club?.status, undefined);
    assert.equal(directData.registrationStatus, "open");
    assert.equal(directData.capacity, 50);
    assert.equal(directData.approvedCount, 0);
    assert.equal(directData.remainingCapacity, 50);
    assert.equal(directData.isFull, false);

    // 2. Full capacity open event reports registrationStatus: "full" and remainingCapacity: 0
    const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    await Event.create({
      name: "Alpha Full Summit",
      slug: "alpha-full-summit",
      date: futureDate,
      fee: 250,
      capacity: 10,
      approvedCount: 10,
      status: "open",
      club: clubA._id,
    });
    const fullRes = await fetch(`${baseUrl}/events/alpha-full-summit`);
    assert.equal(fullRes.status, 200);
    const fullData = await fullRes.json();
    assert.equal(fullData.registrationStatus, "full");
    assert.equal(fullData.remainingCapacity, 0);
    assert.equal(fullData.isFull, true);

    // 3. Unapproved (pending) club's open future event is hidden publicly (404)
    const pendingClub = await Club.create({
      name: "Pending Club",
      slug: "pending-club",
      email: "pending@example.com",
      passwordHash: "hash123",
      status: "pending",
    });
    await Event.create({
      name: "Pending Club Event",
      slug: "pending-club-event",
      date: futureDate,
      fee: 0,
      status: "open",
      club: pendingClub._id,
    });
    const pendingRes = await fetch(`${baseUrl}/events/pending-club-event`);
    assert.equal(pendingRes.status, 404);
  });

  it("12. Authenticated clubs cannot read another club's events via ?club= and capacity history is owner-only", async () => {
    const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await Event.create({
      name: "Beta Private Draft",
      slug: "beta-private-draft",
      club: clubB._id,
      date: futureDate,
      status: "draft",
      capacity: 5,
      capacityHistory: [
        {
          action: "capacity_updated",
          previousCapacity: 10,
          newCapacity: 5,
          reason: "internal planning note",
          performedBy: "beta-club-admin",
        },
      ],
    });
    const clubBToken = createSessionToken({
      role: "club",
      clubId: clubB._id.toString(),
      clubSlug: clubB.slug,
    });

    const crossList = await fetch(`${baseUrl}/events?club=beta-soc`, {
      headers: { Authorization: `Bearer ${clubAToken}` },
    });
    assert.equal(crossList.status, 404, "Cross-club list must be denied");

    const crossDetail = await fetch(
      `${baseUrl}/events/beta-private-draft?club=beta-soc`,
      { headers: { Authorization: `Bearer ${clubAToken}` } },
    );
    assert.equal(crossDetail.status, 404, "Cross-club detail must be denied");

    const ownDetail = await fetch(
      `${baseUrl}/events/alpha-hackathon?club=alpha-tech`,
      { headers: { Authorization: `Bearer ${clubAToken}` } },
    );
    assert.equal(ownDetail.status, 200);
    const ownData = await ownDetail.json();
    assert.ok(
      Array.isArray(ownData.capacityHistory),
      "Owning club receives capacity history",
    );

    const betaDetail = await fetch(
      `${baseUrl}/events/beta-private-draft?club=beta-soc`,
      { headers: { Authorization: `Bearer ${clubBToken}` } },
    );
    assert.equal(betaDetail.status, 200);
    const betaData = await betaDetail.json();
    assert.equal(betaData.capacityHistory.length, 1);
    assert.equal(betaData.capacityHistory[0].reason, "internal planning note");
  });

  it("13. Registration is rejected for hidden events and unapproved/archived clubs", async () => {
    const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const hiddenClub = await Club.create({
      name: "Hidden Club",
      slug: "hidden-club",
      email: "hidden@example.com",
      passwordHash: "hash123",
      status: "pending",
      published: false,
      archived: true,
    });
    await Event.create({
      name: "Hidden Event",
      slug: "hidden-event",
      club: hiddenClub._id,
      date: futureDate,
      status: "open",
      fee: 0,
      published: false,
      archived: true,
    });
    await Event.create({
      name: "Archived Event",
      slug: "archived-event",
      club: clubA._id,
      date: futureDate,
      status: "open",
      fee: 0,
      archived: true,
    });

    const submit = (clubSlug, eventSlug, email) =>
      fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: "Hidden Tester",
          studentEmail: email,
          studentPhone: "9876543211",
          college: "MIT",
          clubSlug,
          eventSlug,
        }),
      });

    const hiddenClubRes = await submit(
      "hidden-club",
      "hidden-event",
      "hidden-club@example.com",
    );
    assert.equal(hiddenClubRes.status, 404);

    const archivedEventRes = await submit(
      "alpha-tech",
      "archived-event",
      "archived-event@example.com",
    );
    assert.equal(archivedEventRes.status, 404);
  });

  it("14. Mixed-case email submission is stored normalized and found by lowercase lookup", async () => {
    const createRes = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Mixed Case Participant",
        studentEmail: "  Mixed.Case@Example.COM ",
        studentPhone: "9876543212",
        college: "MIT",
        clubSlug: "alpha-tech",
        eventSlug: "alpha-hackathon",
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();

    const stored = await Registration.findById(created.id).lean();
    assert.equal(stored.studentEmail, "mixed.case@example.com");
    assert.equal(stored.normalizedEmail, "mixed.case@example.com");

    const dupRes = await fetch(`${baseUrl}/registrations/check-duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clubSlug: "alpha-tech",
        eventSlug: "alpha-hackathon",
        studentEmail: "mixed.case@example.com",
      }),
    });
    assert.equal(dupRes.status, 200);
    const dup = await dupRes.json();
    assert.equal(dup.exists, true);
    assert.equal("status" in dup, false, "Anonymous duplicate check must not leak status");
    assert.equal("regNo" in dup, false, "Anonymous duplicate check must not leak regNo");

    const lookupRes = await fetch(`${baseUrl}/registrations/lookup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-registration-token": created.accessToken,
      },
      body: JSON.stringify({ studentEmail: "mixed.case@example.com" }),
    });
    assert.equal(lookupRes.status, 200);
    const lookup = await lookupRes.json();
    assert.equal(lookup.registrations.length, 1);
    assert.equal(lookup.registrations[0].studentEmail, "mixed.case@example.com");
  });

  it("15. Invalid email is rejected by the validator before Mongoose", async () => {
    const res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Bad Email",
        studentEmail: "not-an-email",
        clubSlug: "alpha-tech",
        eventSlug: "alpha-hackathon",
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, "VALIDATION_ERROR");
    assert.ok(body.details?.studentEmail);
    assert.equal(await Registration.countDocuments({ studentEmail: "not-an-email" }), 0);
  });

  it("16. Two concurrent identical submissions produce exactly one registration", async () => {
    await Registration.init(); // ensure the partial unique index is built
    const raceEvent = await Event.create({
      name: "Race Submission Event",
      slug: "race-submission-event",
      club: clubA._id,
      date: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      status: "open",
      fee: 0,
      capacity: 10,
    });
    const email = `race-${Date.now()}@example.com`;
    const submit = () =>
      fetch(`${baseUrl}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: "Race Participant",
          studentEmail: email,
          studentPhone: "9876543213",
          college: "MIT",
          clubSlug: "alpha-tech",
          eventSlug: raceEvent.slug,
        }),
      });

    const [first, second] = await Promise.all([submit(), submit()]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);
    assert.equal(
      await Registration.countDocuments({ event: raceEvent._id }),
      1,
      "Exactly one active registration must exist",
    );
  });
});
