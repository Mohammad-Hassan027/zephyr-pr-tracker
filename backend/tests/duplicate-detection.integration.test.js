import assert from "node:assert/strict";
import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import registrationService from "../services/registrations/registration.service.js";
import registrationReviewService from "../services/registrations/registration-review.service.js";

async function createRegistration(event, club, overrides = {}) {
  return registrationService.createRegistration({
    studentName: "Alice Walker",
    studentEmail: "alice@example.com",
    studentPhone: "9876543210",
    college: "Engineering College",
    eventSlug: event.slug,
    clubSlug: club.slug,
    ...overrides,
  });
}

async function runDuplicateDetectionIntegrationTests() {
  await setupTestDb();

  try {
    const suffix = Math.random().toString(36).slice(2, 7);
    const club = await Club.create({
      name: `Duplicate Test Club ${suffix}`,
      slug: `duplicate-test-${suffix}`,
      email: `duplicate-${suffix}@club.test`,
      passwordHash: "test-password-hash",
      status: "approved",
      approvedAt: new Date(),
    });
    const paidEvent = await Event.create({
      name: "Paid Duplicate Test",
      slug: `paid-duplicate-${suffix}`,
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
      fee: 100,
      capacity: 50,
    });
    const freeEvent = await Event.create({
      name: "Free Duplicate Test",
      slug: `free-duplicate-${suffix}`,
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
      fee: 0,
      capacity: 50,
    });
    const auth = { role: "club", clubId: club._id.toString() };

    const initial = await createRegistration(paidEvent, club);
    assert.equal(initial.status, "pending");

    // The active unique index allows only one live registration per email and
    // event, so retire the first attempt before exercising duplicate flagging.
    await Registration.updateOne(
      { _id: initial.id },
      { $set: { status: "cancelled" } },
    );

    const duplicate = await createRegistration(paidEvent, club, {
      studentEmail: "  ALICE@example.COM ",
      studentPhone: "+91 98765-43210",
    });
    const duplicateDoc = await Registration.findById(duplicate.id).lean();
    assert.equal(duplicate.status, "pending");
    assert.equal(duplicateDoc.suspicionFlags.isSuspicious, true);
    assert.ok(
      duplicateDoc.suspicionFlags.signals.some(
        (signal) => signal.signal === "SAME_EMAIL_SAME_EVENT",
      ),
    );
    assert.ok(
      duplicateDoc.suspicionFlags.signals.some(
        (signal) => signal.signal === "SAME_PHONE_SAME_EVENT",
      ),
    );

    const crossEvent = await createRegistration(freeEvent, club);
    assert.equal(crossEvent.status, "approved");
    await Registration.updateOne(
      { _id: crossEvent.id },
      { $set: { status: "cancelled" } },
    );
    const freeDuplicate = await createRegistration(freeEvent, club, {
      studentEmail: "ALICE@example.com",
      studentPhone: "+91 98765-43210",
    });
    assert.equal(
      freeDuplicate.status,
      "pending",
      "Suspicious free registrations remain in the review queue",
    );
    assert.equal(freeDuplicate.paymentState, "not_required");

    const resolution = await registrationReviewService.resolveDuplicateFlag({
      id: duplicate.id,
      action: "mark_legitimate",
      notes: "Verified as a separate participant",
      auth,
    });
    assert.equal(resolution.data.suspicionFlags.isSuspicious, false);
    const resolved = await Registration.findById(duplicate.id).lean();
    assert.ok(
      resolved.history.some(
        (entry) => entry.action === "duplicate_flag_resolved",
      ),
    );
  } finally {
    await teardownTestDb();
  }
}

runDuplicateDetectionIntegrationTests()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Duplicate Detection Integration Test Failed:", error);
    process.exit(1);
  });
