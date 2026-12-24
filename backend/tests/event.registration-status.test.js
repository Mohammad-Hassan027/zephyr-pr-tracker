import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getRegistrationStatus,
  getEventRegistrationStatus,
  getEventRegistrationRejectionReason,
  getWaitlistPromotionRejectionReason,
} from "../utils/event-lifecycle.js";

const NOW = new Date("2026-06-15T12:00:00.000Z");
const EVENT_DATE = "2026-07-01T12:00:00.000Z";

function event(overrides = {}) {
  return {
    status: "open",
    date: EVENT_DATE,
    registrationOpensAt: "2026-06-01T00:00:00.000Z",
    registrationDeadline: "2026-06-30T00:00:00.000Z",
    capacity: 100,
    approvedCount: 0,
    waitlistEnabled: true,
    ...overrides,
  };
}

describe("Registration status precedence and registration window", () => {
  it("is opening_soon before registrationOpensAt and open exactly at opening time", () => {
    assert.equal(
      getRegistrationStatus(
        event({ registrationOpensAt: "2026-06-15T12:00:00.001Z" }),
        NOW,
      ),
      "opening_soon",
    );
    assert.equal(
      getRegistrationStatus(
        event({ registrationOpensAt: "2026-06-15T12:00:00.000Z" }),
        NOW,
      ),
      "open",
    );
    assert.equal(
      getRegistrationStatus(
        event({ registrationOpensAt: "2026-06-14T12:00:00.000Z" }),
        NOW,
      ),
      "open",
    );
  });

  it("stays open exactly at the deadline and closes strictly after it", () => {
    assert.equal(
      getRegistrationStatus(
        event({ registrationDeadline: "2026-06-16T00:00:00.000Z" }),
        NOW,
      ),
      "open",
    );
    assert.equal(
      getRegistrationStatus(
        event({ registrationDeadline: "2026-06-15T12:00:00.000Z" }),
        NOW,
      ),
      "open",
    );
    assert.equal(
      getRegistrationStatus(
        event({ registrationDeadline: "2026-06-15T11:59:59.999Z" }),
        NOW,
      ),
      "closed",
    );
  });

  it("treats the event date as expired at or after the scheduled time", () => {
    assert.equal(
      getRegistrationStatus(
        event({ date: "2026-06-15T12:00:00.000Z", registrationDeadline: null }),
        NOW,
      ),
      "expired",
    );
    assert.equal(
      getRegistrationStatus(
        event({ date: "2026-06-01T12:00:00.000Z", registrationDeadline: null }),
        NOW,
      ),
      "expired",
    );
  });

  it("honors explicit lifecycle statuses before window and capacity checks", () => {
    assert.equal(getRegistrationStatus(event({ status: "draft" }), NOW), "draft");
    assert.equal(
      getRegistrationStatus(event({ status: "closed" }), NOW),
      "closed",
    );
    assert.equal(
      getRegistrationStatus(event({ status: "completed" }), NOW),
      "completed",
    );
    assert.equal(
      getRegistrationStatus(
        event({
          status: "draft",
          date: "2020-01-01T00:00:00.000Z",
          approvedCount: 100,
        }),
        NOW,
      ),
      "draft",
    );
    assert.equal(
      getRegistrationStatus(
        event({
          registrationOpensAt: "2026-07-01T00:00:00.000Z",
          approvedCount: 100,
        }),
        NOW,
      ),
      "opening_soon",
    );
  });

  it("reports full when capacity is reached, regardless of waitlist setting", () => {
    const full = event({ capacity: 10, approvedCount: 10, waitlistEnabled: true });
    assert.equal(getRegistrationStatus(full, NOW), "full");
    assert.equal(
      getRegistrationStatus({ ...full, waitlistEnabled: false }, NOW),
      "full",
    );
    assert.equal(
      getRegistrationStatus({ ...full, approvedCount: 11 }, NOW),
      "full",
    );
    assert.equal(
      getRegistrationStatus({ ...full, capacity: null }, NOW),
      "open",
    );
  });

  it("handles missing registration window fields safely", () => {
    assert.equal(
      getRegistrationStatus(
        event({ registrationOpensAt: null, registrationDeadline: null }),
        NOW,
      ),
      "open",
    );
    assert.equal(
      getRegistrationStatus(event({ date: null }), NOW),
      "expired",
    );
  });

  it("never treats invalid timestamps as open", () => {
    assert.equal(
      getRegistrationStatus(
        event({ registrationOpensAt: "not-a-date" }),
        NOW,
      ),
      "closed",
    );
    assert.equal(
      getRegistrationStatus(
        event({ registrationDeadline: "not-a-date" }),
        NOW,
      ),
      "closed",
    );
    assert.equal(getRegistrationStatus(event({ date: "not-a-date" }), NOW), "expired");
  });

  it("returns 409 rejection reasons for not-open, deadline, expired, and full", () => {
    const notOpen = getEventRegistrationRejectionReason(
      event({ registrationOpensAt: "2026-07-01T00:00:00.000Z" }),
      NOW,
    );
    assert.equal(notOpen?.statusCode, 409);
    assert.equal(notOpen?.code, "EVENT_NOT_OPEN");

    const deadline = getEventRegistrationRejectionReason(
      event({ registrationDeadline: "2026-06-01T00:00:00.000Z" }),
      NOW,
    );
    assert.equal(deadline?.statusCode, 409);
    assert.equal(deadline?.code, "EVENT_CLOSED");

    const expired = getEventRegistrationRejectionReason(
      event({ date: "2026-06-01T00:00:00.000Z", registrationDeadline: null }),
      NOW,
    );
    assert.equal(expired?.statusCode, 409);
    assert.equal(expired?.code, "EVENT_EXPIRED");

    const full = event({ capacity: 5, approvedCount: 5, waitlistEnabled: false });
    const fullReason = getEventRegistrationRejectionReason(full, NOW);
    assert.equal(fullReason?.statusCode, 409);
    assert.equal(fullReason?.code, "EVENT_FULL");

    assert.equal(
      getEventRegistrationRejectionReason(
        { ...full, waitlistEnabled: true },
        NOW,
        { joinWaitlist: true },
      ),
      null,
    );
    assert.equal(
      getEventRegistrationRejectionReason(
        { ...full, waitlistEnabled: true },
        NOW,
        { joinWaitlist: false },
      )?.code,
      "EVENT_FULL",
    );
  });

  it("keeps existing 422 responses for explicit lifecycle states", () => {
    assert.equal(
      getEventRegistrationRejectionReason(event({ status: "draft" }), NOW)
        ?.statusCode,
      422,
    );
    assert.equal(
      getEventRegistrationRejectionReason(event({ status: "closed" }), NOW)
        ?.statusCode,
      422,
    );
    assert.equal(
      getEventRegistrationRejectionReason(event({ status: "completed" }), NOW)
        ?.statusCode,
      422,
    );
  });

  it("exposes consistent capacity metadata alongside the status", () => {
    const info = getEventRegistrationStatus(
      event({ capacity: 20, approvedCount: 8, waitlistedCount: 2 }),
      NOW,
    );
    assert.equal(info.registrationStatus, "open");
    assert.equal(info.capacity, 20);
    assert.equal(info.approvedCount, 8);
    assert.equal(info.waitlistedCount, 2);
    assert.equal(info.remainingCapacity, 12);
    assert.equal(info.isFull, false);
  });

  it("evaluates waitlist promotion eligibility using shared lifecycle and date-only rules", () => {
    assert.equal(getWaitlistPromotionRejectionReason(event(), NOW), null);
    assert.equal(
      getWaitlistPromotionRejectionReason(
        event({ capacity: 10, approvedCount: 10, waitlistEnabled: false }),
        NOW,
      ),
      null,
      "Full status is handled atomically at capacity reservation time",
    );

    const closed = getWaitlistPromotionRejectionReason(
      event({ status: "closed" }),
      NOW,
    );
    assert.equal(closed?.statusCode, 422);
    assert.equal(closed?.code, "EVENT_CLOSED");

    const completed = getWaitlistPromotionRejectionReason(
      event({ status: "completed" }),
      NOW,
    );
    assert.equal(completed?.statusCode, 422);
    assert.equal(completed?.code, "EVENT_EXPIRED");

    const expired = getWaitlistPromotionRejectionReason(
      event({ date: "2026-06-15T12:00:00.000Z", registrationDeadline: null }),
      NOW,
    );
    assert.equal(expired?.statusCode, 409);
    assert.equal(expired?.code, "EVENT_EXPIRED");

    const draft = getWaitlistPromotionRejectionReason(
      event({ status: "draft" }),
      NOW,
    );
    assert.equal(draft?.statusCode, 422);
    assert.equal(draft?.code, "EVENT_NOT_OPEN");

    const beforeOpen = getWaitlistPromotionRejectionReason(
      event({ registrationOpensAt: "2026-06-15T12:00:00.001Z" }),
      NOW,
    );
    assert.equal(beforeOpen?.statusCode, 409);
    assert.equal(beforeOpen?.code, "EVENT_NOT_OPEN");

    const pastDeadline = getWaitlistPromotionRejectionReason(
      event({ registrationDeadline: "2026-06-15T11:59:59.999Z" }),
      NOW,
    );
    assert.equal(pastDeadline?.statusCode, 409);
    assert.equal(pastDeadline?.code, "EVENT_CLOSED");

    const invalidDate = getWaitlistPromotionRejectionReason(
      event({ date: "not-a-date" }),
      NOW,
    );
    assert.equal(invalidDate?.statusCode, 409);
    assert.equal(invalidDate?.code, "EVENT_EXPIRED");

    // Date-only event remains eligible through the end of its configured UTC day
    const dateOnlyEvent = event({
      date: "2026-06-15",
      registrationDeadline: "2026-06-15",
      registrationOpensAt: null,
    });
    assert.equal(
      getWaitlistPromotionRejectionReason(
        dateOnlyEvent,
        new Date("2026-06-15T00:00:00.000Z"),
      ),
      null,
    );
    assert.equal(
      getWaitlistPromotionRejectionReason(
        dateOnlyEvent,
        new Date("2026-06-15T23:59:59.998Z"),
      ),
      null,
    );
    assert.equal(
      getWaitlistPromotionRejectionReason(
        dateOnlyEvent,
        new Date("2026-06-16T00:00:00.000Z"),
      )?.code,
      "EVENT_CLOSED",
    );
    assert.equal(
      getWaitlistPromotionRejectionReason(
        event({
          date: "2026-06-15",
          registrationDeadline: null,
          registrationOpensAt: null,
        }),
        new Date("2026-06-16T00:00:00.000Z"),
      )?.code,
      "EVENT_EXPIRED",
    );
  });
});
