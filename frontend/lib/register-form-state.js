/**
 * Pure state helper for /register/[clubSlug] registration form and empty-club gating.
 * Kept framework-agnostic so both RegisterForm.tsx and Node regression tests can execute it.
 */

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
}) {
  const list = Array.isArray(events) ? events : [];
  const checkOpen = typeof isEventOpen === "function" ? isEventOpen : () => true;

  const registerableEvents = list.filter((ev) => {
    if (!ev || !checkOpen(ev)) return false;
    if (isEventAtCapacity(ev) && ev.waitlistEnabled === false) return false;
    return true;
  });
  const hasOpenEvents = registerableEvents.length > 0;
  const selectedEvent =
    registerableEvents.find((ev) => ev.slug === selectedEventSlug) || null;
  const isSelectedEventFull = Boolean(selectedEvent && isEventAtCapacity(selectedEvent));
  const isSelectedEventWaitlist = Boolean(
    isSelectedEventFull && selectedEvent?.waitlistEnabled !== false,
  );
  const requestedEventWasClosed = Boolean(
    initialEventSlug && !registerableEvents.some((ev) => ev.slug === initialEventSlug),
  );

  const preservedReferralCode = normalizeReferralCode(referralCode);
  const clubDirectoryHref = "/clubs";
  const clubSelectorHref = preservedReferralCode
    ? `/register?ref=${encodeURIComponent(preservedReferralCode)}`
    : "/register";

  const canSubmit = Boolean(
    hasOpenEvents &&
      selectedEvent &&
      checkOpen(selectedEvent) &&
      (!isSelectedEventFull || isSelectedEventWaitlist),
  );

  return {
    registerableEvents,
    hasOpenEvents,
    selectedEvent,
    isSelectedEventFull,
    isSelectedEventWaitlist,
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
