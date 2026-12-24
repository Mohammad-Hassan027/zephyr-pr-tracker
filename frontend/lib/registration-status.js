/**
 * registration-status.js
 *
 * Single source of truth for frontend registration availability. Framework
 * agnostic so React components, view-model helpers, and Node tests all share
 * the exact same precedence rules as the Express backend.
 *
 * Status precedence:
 *   draft > completed > closed > opening_soon > deadline closed > expired > full > open
 */

const EVENT_REGISTRATION_STATUSES = [
  "draft",
  "opening_soon",
  "open",
  "full",
  "closed",
  "expired",
  "completed",
];

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function toTimestamp(value, { endOfDay = false } = {}) {
  if (value === null || value === undefined || value === "") {
    return { state: "missing", ms: null };
  }
  const normalized =
    endOfDay && typeof value === "string" && DATE_ONLY_PATTERN.test(value.trim())
      ? `${value.trim()}T23:59:59.999Z`
      : value;
  const parsed = normalized instanceof Date ? normalized : new Date(normalized);
  const ms = parsed.getTime();
  if (!Number.isFinite(ms)) {
    return { state: "invalid", ms: null };
  }
  return { state: "valid", ms };
}

function resolveNow(now) {
  const parsed = now instanceof Date ? now : new Date(now);
  return Number.isFinite(parsed.getTime()) ? parsed.getTime() : Date.now();
}

/**
 * @param {Object} event
 * @param {Date|string|number} [now]
 * @returns {{ status: string, reason: string|null }}
 */
function getRegistrationStatusDetails(event, now = new Date()) {
  if (!event) {
    return { status: "closed", reason: "event_not_found" };
  }

  const lifecycleStatus = event.status || "open";
  if (lifecycleStatus === "draft") {
    return { status: "draft", reason: "draft" };
  }
  if (lifecycleStatus === "completed") {
    return { status: "completed", reason: "completed" };
  }
  if (lifecycleStatus === "closed") {
    return { status: "closed", reason: "explicitly_closed" };
  }

  const nowMs = resolveNow(now);
  const opensAt = toTimestamp(event.registrationOpensAt);
  const deadline = toTimestamp(event.registrationDeadline, { endOfDay: true });
  const eventDate = toTimestamp(event.date, { endOfDay: true });

  if (opensAt.state === "invalid") {
    return { status: "closed", reason: "invalid_registration_opens_at" };
  }
  if (opensAt.state === "valid" && nowMs < opensAt.ms) {
    return { status: "opening_soon", reason: "registration_not_open_yet" };
  }

  if (deadline.state === "invalid") {
    return { status: "closed", reason: "invalid_registration_deadline" };
  }
  if (deadline.state === "valid" && nowMs > deadline.ms) {
    return { status: "closed", reason: "registration_deadline_passed" };
  }

  if (eventDate.state === "missing") {
    return { status: "expired", reason: "missing_event_date" };
  }
  if (eventDate.state === "invalid") {
    return { status: "expired", reason: "invalid_event_date" };
  }
  if (nowMs >= eventDate.ms) {
    return { status: "expired", reason: "event_date_passed" };
  }

  const hasCapacity = event.capacity !== null && event.capacity !== undefined;
  const capacity = hasCapacity ? Number(event.capacity) : null;
  const approvedCount = Math.max(0, Number(event.approvedCount ?? 0) || 0);
  if (hasCapacity && Number.isFinite(capacity) && approvedCount >= capacity) {
    return { status: "full", reason: "capacity_full" };
  }

  return { status: "open", reason: null };
}

/**
 * @param {Object} event
 * @param {Date|string|number} [now]
 * @returns {"draft"|"opening_soon"|"open"|"full"|"closed"|"expired"|"completed"}
 */
function getRegistrationStatus(event, now = new Date()) {
  return getRegistrationStatusDetails(event, now).status;
}

/**
 * Evaluates whether an event's lifecycle and registration window allow
 * promoting a participant from the waitlist. Capacity availability is checked
 * separately so callers can distinguish full events from closed/expired ones.
 *
 * @param {Object} event
 * @param {Date|string|number} [now]
 * @returns {{
 *   eligible: boolean,
 *   status: string,
 *   reason: string|null,
 *   code: string|null,
 *   label: string|null,
 *   message: string|null,
 * }}
 */
function getWaitlistPromotionEligibility(event, now = new Date()) {
  const { status, reason } = getRegistrationStatusDetails(event, now);

  switch (reason) {
    case "draft":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_NOT_OPEN",
        label: "Draft",
        message: "Cannot promote from waitlist because registration for this event is not open",
      };
    case "completed":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_EXPIRED",
        label: "Completed",
        message: "Cannot promote from waitlist because this event has already completed",
      };
    case "explicitly_closed":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_CLOSED",
        label: "Closed",
        message: "Cannot promote from waitlist because registration for this event is closed",
      };
    case "invalid_registration_opens_at":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_NOT_OPEN",
        label: "Window Invalid",
        message: "Cannot promote from waitlist because the registration opening time is invalid",
      };
    case "registration_not_open_yet":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_NOT_OPEN",
        label: "Not Open Yet",
        message: "Cannot promote from waitlist before the registration opening time",
      };
    case "invalid_registration_deadline":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_CLOSED",
        label: "Window Invalid",
        message: "Cannot promote from waitlist because the registration deadline is invalid",
      };
    case "registration_deadline_passed":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_CLOSED",
        label: "Deadline Passed",
        message: "Cannot promote from waitlist after the registration deadline has passed",
      };
    case "missing_event_date":
    case "invalid_event_date":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_EXPIRED",
        label: "No Valid Date",
        message: "Cannot promote from waitlist because this event has no valid date",
      };
    case "event_date_passed":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_EXPIRED",
        label: "Expired",
        message: "Cannot promote from waitlist because this event has already expired",
      };
    case "event_not_found":
      return {
        eligible: false,
        status,
        reason,
        code: "EVENT_NOT_FOUND",
        label: "Unavailable",
        message: "Event not found",
      };
    case "capacity_full":
    default:
      return {
        eligible: true,
        status,
        reason,
        code: null,
        label: null,
        message: null,
      };
  }
}

module.exports = {
  EVENT_REGISTRATION_STATUSES,
  getRegistrationStatus,
  getRegistrationStatusDetails,
  getWaitlistPromotionEligibility,
};
