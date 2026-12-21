/**
 * Pure state helper for /register/[clubSlug] registration form and empty-club gating.
 * Kept framework-agnostic so both RegisterForm.tsx and Node regression tests can execute it.
 */

const { getRegistrationStatus } = require("./registration-status.js");

function normalizeReferralCode(referralCode) {
  return typeof referralCode === "string" ? referralCode.trim().toUpperCase() : "";
}

function isEventAtCapacity(ev) {
  if (!ev || ev.capacity === null || ev.capacity === undefined) return false;
  const cap = Number(ev.capacity);
  if (!Number.isFinite(cap)) return false;
  const approved = Math.max(0, Number(ev.approvedCount ?? 0) || 0);
  return approved >= cap;
}

function getRegistrationFormState({
  events,
  selectedEventSlug = "",
  referralCode = "",
  initialEventSlug = "",
  isEventOpen,
  now = new Date(),
}) {
  const list = Array.isArray(events) ? events : [];
  const checkOpen = typeof isEventOpen === "function" ? isEventOpen : () => true;

  const evaluated = list
    .filter(Boolean)
    .map((ev) => ({ event: ev, status: getRegistrationStatus(ev, now) }));

  const registerableEvents = evaluated
    .filter(({ event, status }) => {
      if (status === "open") return checkOpen(event);
      // Full events remain selectable only when the waitlist is available.
      if (status === "full") return event.waitlistEnabled !== false;
      return false;
    })
    .map(({ event }) => event);

  const openingSoonEvents = evaluated
    .filter(({ status }) => status === "opening_soon")
    .map(({ event }) => event);

  const hasOpenEvents = registerableEvents.length > 0;
  const selectedEvent =
    registerableEvents.find((ev) => ev.slug === selectedEventSlug) || null;
  const selectedEventStatus = selectedEvent
    ? getRegistrationStatus(selectedEvent, now)
    : null;
  const isSelectedEventFull = selectedEventStatus === "full";
  const isSelectedEventWaitlist = Boolean(
    isSelectedEventFull && selectedEvent?.waitlistEnabled !== false,
  );
  const requestedEvent = initialEventSlug
    ? evaluated.find(({ event }) => event.slug === initialEventSlug)
    : null;
  const requestedEventStatus = requestedEvent?.status || null;
  const requestedEventOpeningSoon = requestedEventStatus === "opening_soon";
  const requestedEventWasClosed = Boolean(
    initialEventSlug &&
      !registerableEvents.some((ev) => ev.slug === initialEventSlug),
  );

  const preservedReferralCode = normalizeReferralCode(referralCode);
  const clubDirectoryHref = "/clubs";
  const clubSelectorHref = preservedReferralCode
    ? `/register?ref=${encodeURIComponent(preservedReferralCode)}`
    : "/register";

  const canSubmit = Boolean(
    selectedEvent &&
      (selectedEventStatus === "open" ||
        (selectedEventStatus === "full" && isSelectedEventWaitlist)),
  );

  return {
    registerableEvents,
    openingSoonEvents,
    hasOpenEvents,
    selectedEvent,
    selectedEventStatus,
    isSelectedEventFull,
    isSelectedEventWaitlist,
    requestedEventStatus,
    requestedEventOpeningSoon,
    requestedEventWasClosed,
    preservedReferralCode,
    clubDirectoryHref,
    clubSelectorHref,
    canSubmit,
  };
}

module.exports = {
  normalizeReferralCode,
  isEventAtCapacity,
  getRegistrationFormState,
};
