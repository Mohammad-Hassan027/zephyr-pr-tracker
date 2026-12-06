/**
 * Pure state helper for /register/[clubSlug] registration form and empty-club gating.
 * Kept framework-agnostic so both RegisterForm.tsx and Node regression tests can execute it.
 */

function normalizeReferralCode(referralCode) {
  return typeof referralCode === "string" ? referralCode.trim().toUpperCase() : "";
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

  const registerableEvents = list.filter((ev) => Boolean(ev && checkOpen(ev)));
  const hasOpenEvents = registerableEvents.length > 0;
  const selectedEvent =
    registerableEvents.find((ev) => ev.slug === selectedEventSlug) || null;
  const requestedEventWasClosed = Boolean(
    initialEventSlug && !registerableEvents.some((ev) => ev.slug === initialEventSlug),
  );

  const preservedReferralCode = normalizeReferralCode(referralCode);
  const clubDirectoryHref = "/clubs";
  const clubSelectorHref = preservedReferralCode
    ? `/register?ref=${encodeURIComponent(preservedReferralCode)}`
    : "/register";

  const canSubmit = Boolean(hasOpenEvents && selectedEvent && checkOpen(selectedEvent));

  return {
    registerableEvents,
    hasOpenEvents,
    selectedEvent,
    requestedEventWasClosed,
    preservedReferralCode,
    clubDirectoryHref,
    clubSelectorHref,
    canSubmit,
  };
}

module.exports = {
  normalizeReferralCode,
  getRegistrationFormState,
};
