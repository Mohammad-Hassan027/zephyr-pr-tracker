import assert from "node:assert/strict";
import registrationStatus from "../lib/registration-status.js";
import eventDetailState from "../lib/event-detail-state.js";
import registerFormState from "../lib/register-form-state.js";
import {
  getRegistrationStatus as getBackendRegistrationStatus,
  getWaitlistPromotionRejectionReason,
} from "../../backend/utils/event-lifecycle.js";

const { getRegistrationStatus, getWaitlistPromotionEligibility } = registrationStatus;
const { getEventDetailState } = eventDetailState;
const { getRegistrationFormState } = registerFormState;

const NOW = new Date("2026-06-15T12:00:00.000Z");
const EVENT_DATE = "2026-07-01T12:00:00.000Z";

function event(overrides = {}) {
  return {
    slug: "demo-event",
    name: "Demo Event",
    status: "open",
    date: EVENT_DATE,
    registrationOpensAt: "2026-06-01T00:00:00.000Z",
    registrationDeadline: "2026-06-30T00:00:00.000Z",
    capacity: 100,
    approvedCount: 0,
    waitlistedCount: 0,
    waitlistEnabled: true,
    ...overrides,
  };
}

let passed = 0;
function check(condition, label) {
  assert.ok(condition, label);
  console.log(`  ✔ ${label}`);
  passed++;
}

console.log("\n=== RUNNING FRONTEND REGISTRATION STATUS TESTS ===");

check(
  getRegistrationStatus(
    event({ registrationOpensAt: "2026-06-15T12:00:00.001Z" }),
    NOW,
  ) === "opening_soon",
  "Before registrationOpensAt is opening_soon",
);
check(
  getRegistrationStatus(
    event({ registrationOpensAt: "2026-06-15T12:00:00.000Z" }),
    NOW,
  ) === "open",
  "Exactly at registrationOpensAt is open",
);
check(
  getRegistrationStatus(
    event({ registrationOpensAt: "2026-06-14T12:00:00.000Z" }),
    NOW,
  ) === "open",
  "After registrationOpensAt is open",
);
check(
  getRegistrationStatus(
    event({ registrationDeadline: "2026-06-15T12:00:00.000Z" }),
    NOW,
  ) === "open",
  "Exactly at registrationDeadline remains open",
);
check(
  getRegistrationStatus(
    event({ registrationDeadline: "2026-06-15T11:59:59.999Z" }),
    NOW,
  ) === "closed",
  "After registrationDeadline is closed",
);
check(
  getRegistrationStatus(
    event({ date: "2026-06-15T12:00:00.000Z", registrationDeadline: null }),
    NOW,
  ) === "expired",
  "Event date reached is expired",
);
check(
  getRegistrationStatus(event({ status: "draft", date: "2020-01-01" }), NOW) ===
    "draft",
  "Draft takes precedence over dates",
);
check(
  getRegistrationStatus(event({ status: "completed", approvedCount: 100 }), NOW) ===
    "completed",
  "Completed takes precedence over capacity",
);
check(
  getRegistrationStatus(event({ status: "closed" }), NOW) === "closed",
  "Explicitly closed stays closed",
);
check(
  getRegistrationStatus(
    event({ registrationOpensAt: "2026-07-01T00:00:00.000Z", approvedCount: 100 }),
    NOW,
  ) === "opening_soon",
  "Opening soon takes precedence over full capacity",
);
check(
  getRegistrationStatus(event({ capacity: 10, approvedCount: 10 }), NOW) ===
    "full",
  "Reached capacity is full",
);
check(
  getRegistrationStatus(
    event({ capacity: 10, approvedCount: 10, waitlistEnabled: true }),
    NOW,
  ) === "full",
  "Full status is independent of waitlist setting",
);
check(
  getRegistrationStatus(
    event({ registrationOpensAt: null, registrationDeadline: null }),
    NOW,
  ) === "open",
  "Missing opening/deadline fields do not block registration",
);
check(
  getRegistrationStatus(event({ date: null }), NOW) === "expired",
  "Missing event date is expired",
);
check(
  getRegistrationStatus(event({ registrationOpensAt: "bad-date" }), NOW) ===
    "closed",
  "Invalid registrationOpensAt never yields open",
);
check(
  getRegistrationStatus(event({ registrationDeadline: "bad-date" }), NOW) ===
    "closed",
  "Invalid registrationDeadline never yields open",
);
check(
  getRegistrationStatus(event({ date: "bad-date" }), NOW) === "expired",
  "Invalid event date is expired",
);

const openingSoonDetail = getEventDetailState({
  event: event({
    registrationOpensAt: "2026-07-01T00:00:00.000Z",
    club: { name: "Demo Club", slug: "demo-club" },
  }),
  now: NOW,
});
check(
  openingSoonDetail.registrationStatus === "opening_soon" &&
    openingSoonDetail.canRegister === false &&
    openingSoonDetail.canJoinWaitlist === false &&
    openingSoonDetail.ctaLabel === "Opening Soon" &&
    openingSoonDetail.registrationStatusLabel === "Opening Soon",
  "Event detail renders an opening-soon CTA that cannot register",
);

const deadlineDetail = getEventDetailState({
  event: event({
    registrationDeadline: "2026-06-01T00:00:00.000Z",
    club: { name: "Demo Club", slug: "demo-club" },
  }),
  now: NOW,
});
check(
  deadlineDetail.registrationStatus === "closed" &&
    deadlineDetail.registrationStatusDescription.includes("deadline") &&
    deadlineDetail.canRegister === false,
  "Event detail reports the passed registration deadline as closed",
);

const fullWaitlistDetail = getEventDetailState({
  event: event({
    capacity: 10,
    approvedCount: 10,
    waitlistEnabled: true,
    club: { name: "Demo Club", slug: "demo-club" },
  }),
  now: NOW,
});
check(
  fullWaitlistDetail.registrationStatus === "full" &&
    fullWaitlistDetail.canRegister === false &&
    fullWaitlistDetail.canJoinWaitlist === true,
  "Full event with waitlist enabled can join the waitlist",
);

const fullNoWaitlistDetail = getEventDetailState({
  event: event({
    capacity: 10,
    approvedCount: 10,
    waitlistEnabled: false,
    club: { name: "Demo Club", slug: "demo-club" },
  }),
  now: NOW,
});
check(
  fullNoWaitlistDetail.canJoinWaitlist === false &&
    fullNoWaitlistDetail.ctaLabel === "Registration Full",
  "Full event with waitlist disabled cannot join the waitlist",
);

const openingSoonEvent = event({
  slug: "opening-soon",
  name: "Opening Soon",
  registrationOpensAt: "2026-07-01T00:00:00.000Z",
});
const fullWaitlistEvent = event({
  slug: "full-waitlist",
  name: "Full Waitlist",
  capacity: 10,
  approvedCount: 10,
  waitlistEnabled: true,
});
const fullNoWaitlistEvent = event({
  slug: "full-disabled",
  name: "Full Disabled",
  capacity: 10,
  approvedCount: 10,
  waitlistEnabled: false,
});
const openEvent = event({ slug: "open-event", name: "Open Event" });

const formState = getRegistrationFormState({
  events: [openingSoonEvent, openEvent, fullWaitlistEvent, fullNoWaitlistEvent],
  selectedEventSlug: "open-event",
  initialEventSlug: "opening-soon",
  isEventOpen: (ev) => getRegistrationStatus(ev, NOW) === "open",
  now: NOW,
});
check(
  formState.registerableEvents.length === 2 &&
    formState.registerableEvents.some((ev) => ev.slug === "open-event") &&
    formState.registerableEvents.some((ev) => ev.slug === "full-waitlist") &&
    formState.openingSoonEvents.length === 1 &&
    formState.openingSoonEvents[0].slug === "opening-soon" &&
    formState.canSubmit === true,
  "Registration selector allows open/full-waitlist, excludes full-disabled, and surfaces opening-soon separately",
);
check(
  formState.requestedEventOpeningSoon === true &&
    formState.requestedEventWasClosed === true,
  "Requested opening-soon event is flagged separately from a closed event",
);

const openingSoonSelection = getRegistrationFormState({
  events: [openingSoonEvent],
  selectedEventSlug: "opening-soon",
  isEventOpen: (ev) => getRegistrationStatus(ev, NOW) === "open",
  now: NOW,
});
check(
  openingSoonSelection.selectedEvent === null &&
    openingSoonSelection.canSubmit === false,
  "Opening-soon selection cannot be submitted",
);

const parityMatrix = [
  event(),
  event({ registrationOpensAt: "2026-07-01T00:00:00.000Z" }),
  event({ registrationDeadline: "2026-06-01T00:00:00.000Z" }),
  event({ date: "2026-06-01T00:00:00.000Z", registrationDeadline: null }),
  event({ status: "draft" }),
  event({ status: "completed" }),
  event({ status: "closed" }),
  event({ capacity: 1, approvedCount: 1 }),
  event({ registrationOpensAt: null, registrationDeadline: null }),
  event({ registrationOpensAt: "invalid" }),
  event({ registrationDeadline: "invalid" }),
  event({ date: "invalid" }),
];
check(
  parityMatrix.every(
    (ev) => getRegistrationStatus(ev, NOW) === getBackendRegistrationStatus(ev, NOW),
  ),
  "Frontend and backend status helpers agree across the precedence matrix",
);

const promotionMatrix = [
  ...parityMatrix,
  event({ date: "2026-06-15", registrationDeadline: "2026-06-15", registrationOpensAt: null }),
  event({ date: "2026-06-14", registrationDeadline: null, registrationOpensAt: null }),
];
check(
  promotionMatrix.every((ev) => {
    const fe = getWaitlistPromotionEligibility(ev, NOW);
    const be = getWaitlistPromotionRejectionReason(ev, NOW);
    return fe.eligible === (be === null) && (fe.eligible || fe.code === be?.code);
  }),
  "Frontend and backend waitlist promotion eligibility agree across lifecycle and date-only cases",
);
check(
  getWaitlistPromotionEligibility(
    event({ date: "2026-06-15", registrationDeadline: "2026-06-15", registrationOpensAt: null }),
    new Date("2026-06-15T23:59:59.998Z"),
  ).eligible === true,
  "Date-only event remains eligible for promotion through the end of its configured UTC day",
);

console.log(`✅ ALL ${passed} FRONTEND REGISTRATION STATUS TESTS PASSED`);
