/**
 * event-lifecycle.js
 *
 * Shared domain logic for event lifecycle states, registration windows, and
 * capacity availability. Supported lifecycle states:
 *   - 'draft'     : In preparation by club admin; not publicly visible or registerable.
 *   - 'open'      : Published and active; registerable inside the configured window.
 *   - 'closed'    : Explicitly closed by admin (e.g. registration window closed).
 *   - 'completed' : Event has concluded.
 *
 * Registration status is derived from lifecycle status, registration window,
 * event date and capacity. All date handling is UTC-compatible: Date values and
 * ISO strings are compared as epoch milliseconds.
 */

export const EVENT_REGISTRATION_STATUSES = [
  "draft",
  "opening_soon",
  "open",
  "full",
  "closed",
  "expired",
  "completed",
];

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes an optional timestamp without confusing "missing" with "invalid".
 * Date-only strings (YYYY-MM-DD) can be evaluated as end-of-UTC-day to match
 * canonical event storage semantics.
 * @param {Date|string|number|null|undefined} value
 * @param {{ endOfDay?: boolean }} [options]
 * @returns {{ state: "missing"|"invalid"|"valid", ms: number|null }}
 */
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
 * Checks if an event is expired based on its date.
 * Undated events or events with invalid dates are treated as expired/non-registerable.
 *
 * @param {Object} event - Event object with optional date property
 * @param {Date|string|number} [now=new Date()] - Reference point in time
 * @returns {boolean} True if event has passed or date is invalid/missing
 */
export function isEventExpired(event, now = new Date()) {
  if (!event || !event.date) {
    return true;
  }
  const eventDate = toTimestamp(event.date, { endOfDay: true });
  if (eventDate.state !== "valid") {
    return true;
  }
  return eventDate.ms <= resolveNow(now);
}

/**
 * Resolves the registration status plus the reason for that status.
 * Precedence is intentional and shared by every consumer:
 *   draft > completed > closed > opening_soon > deadline closed > expired > full > open
 *
 * @param {Object} event
 * @param {Date|string|number} [now=new Date()]
 * @returns {{ status: string, reason: string }}
 */
export function getRegistrationStatusDetails(event, now = new Date()) {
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

  // An invalid opening timestamp cannot prove the window is open.
  if (opensAt.state === "invalid") {
    return { status: "closed", reason: "invalid_registration_opens_at" };
  }
  if (opensAt.state === "valid" && nowMs < opensAt.ms) {
    return { status: "opening_soon", reason: "registration_not_open_yet" };
  }

  // An invalid deadline cannot prove the window is still open.
  if (deadline.state === "invalid") {
    return { status: "closed", reason: "invalid_registration_deadline" };
  }
  if (deadline.state === "valid" && nowMs > deadline.ms) {
    return { status: "closed", reason: "registration_deadline_passed" };
  }

  // Missing or invalid event dates are non-registerable, matching existing behavior.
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
  if (
    hasCapacity &&
    Number.isFinite(capacity) &&
    approvedCount >= capacity
  ) {
    return { status: "full", reason: "capacity_full" };
  }

  return { status: "open", reason: null };
}

/**
 * Returns the effective registration status for an event.
 *
 * @param {Object} event
 * @param {Date|string|number} [now=new Date()]
 * @returns {"draft"|"opening_soon"|"open"|"full"|"closed"|"expired"|"completed"}
 */
export function getRegistrationStatus(event, now = new Date()) {
  return getRegistrationStatusDetails(event, now).status;
}

/**
 * Evaluates whether an event is currently open for participant registrations.
 * A full event with waitlist enabled is not "open"; callers that support the
 * waitlist should use getEventRegistrationStatus/getRegistrationStatus.
 *
 * @param {Object} event - Event document or plain object
 * @param {Date|string|number} [now=new Date()] - Reference point in time
 * @returns {boolean}
 */
export function isEventRegistrationOpen(event, now = new Date()) {
  return getRegistrationStatus(event, now) === "open";
}

/**
 * Evaluates whether an event should appear in the public catalog / directory.
 * Excludes draft, closed, completed, and expired events. Opening-soon events
 * remain visible so participants can discover them.
 *
 * @param {Object} event
 * @param {Date|string|number} [now=new Date()]
 * @returns {boolean}
 */
export function isEventPubliclyVisible(event, now = new Date()) {
  if (!event) return false;
  const status = getRegistrationStatus(event, now);
  return !["draft", "closed", "completed", "expired"].includes(status);
}

/**
 * Returns a stable error reason and HTTP-safe code when an event is not registerable.
 *
 * @param {Object} event
 * @param {Date|string|number} [now=new Date()]
 * @param {{ joinWaitlist?: boolean }} [options]
 * @returns {{ code: string, error: string, statusCode: number } | null}
 */
export function getEventRegistrationRejectionReason(
  event,
  now = new Date(),
  options = {},
) {
  if (!event) {
    return {
      code: "EVENT_NOT_FOUND",
      error: "Event not found",
      statusCode: 404,
    };
  }

  const { reason } = getRegistrationStatusDetails(event, now);

  switch (reason) {
    case "draft":
      return {
        code: "EVENT_NOT_OPEN",
        error: "Registration for this event is not open",
        statusCode: 422,
      };
    case "completed":
      return {
        code: "EVENT_EXPIRED",
        error: "Registration for this event is closed",
        statusCode: 422,
      };
    case "explicitly_closed":
      return {
        code: "EVENT_CLOSED",
        error: "Registration for this event is closed",
        statusCode: 422,
      };
    case "invalid_registration_opens_at":
      return {
        code: "EVENT_NOT_OPEN",
        error: "Registration opening time is invalid",
        statusCode: 409,
      };
    case "registration_not_open_yet":
      return {
        code: "EVENT_NOT_OPEN",
        error: "Registration for this event has not opened yet",
        statusCode: 409,
      };
    case "invalid_registration_deadline":
      return {
        code: "EVENT_CLOSED",
        error: "Registration deadline is invalid",
        statusCode: 409,
      };
    case "registration_deadline_passed":
      return {
        code: "EVENT_CLOSED",
        error: "Registration deadline has passed",
        statusCode: 409,
      };
    case "missing_event_date":
    case "invalid_event_date":
    case "event_date_passed":
      return {
        code: "EVENT_EXPIRED",
        error: "Registration for this event is closed",
        statusCode: 409,
      };
    case "capacity_full":
      if (event.waitlistEnabled === false || options.joinWaitlist === false) {
        return {
          code: "EVENT_FULL",
          error: "Event capacity has been reached",
          statusCode: 409,
        };
      }
      return null;
    case "event_not_found":
      return {
        code: "EVENT_NOT_FOUND",
        error: "Event not found",
        statusCode: 404,
      };
    default:
      return null;
  }
}

/**
 * Evaluates whether an event's lifecycle and registration window allow
 * promoting a participant from the waitlist. Capacity availability is checked
 * atomically by reserveEventCapacity(), so "capacity_full" returns null here.
 *
 * @param {Object} event
 * @param {Date|string|number} [now=new Date()]
 * @returns {{ code: string, error: string, statusCode: number } | null}
 */
export function getWaitlistPromotionRejectionReason(event, now = new Date()) {
  if (!event) {
    return {
      code: "EVENT_NOT_FOUND",
      error: "Event not found",
      statusCode: 404,
    };
  }

  const { reason } = getRegistrationStatusDetails(event, now);

  switch (reason) {
    case "draft":
      return {
        code: "EVENT_NOT_OPEN",
        error: "Cannot promote from waitlist because registration for this event is not open",
        statusCode: 422,
      };
    case "completed":
      return {
        code: "EVENT_EXPIRED",
        error: "Cannot promote from waitlist because this event has already completed",
        statusCode: 422,
      };
    case "explicitly_closed":
      return {
        code: "EVENT_CLOSED",
        error: "Cannot promote from waitlist because registration for this event is closed",
        statusCode: 422,
      };
    case "invalid_registration_opens_at":
      return {
        code: "EVENT_NOT_OPEN",
        error: "Cannot promote from waitlist because the registration opening time is invalid",
        statusCode: 409,
      };
    case "registration_not_open_yet":
      return {
        code: "EVENT_NOT_OPEN",
        error: "Cannot promote from waitlist before the registration opening time",
        statusCode: 409,
      };
    case "invalid_registration_deadline":
      return {
        code: "EVENT_CLOSED",
        error: "Cannot promote from waitlist because the registration deadline is invalid",
        statusCode: 409,
      };
    case "registration_deadline_passed":
      return {
        code: "EVENT_CLOSED",
        error: "Cannot promote from waitlist after the registration deadline has passed",
        statusCode: 409,
      };
    case "missing_event_date":
    case "invalid_event_date":
      return {
        code: "EVENT_EXPIRED",
        error: "Cannot promote from waitlist because this event has no valid date",
        statusCode: 409,
      };
    case "event_date_passed":
      return {
        code: "EVENT_EXPIRED",
        error: "Cannot promote from waitlist because this event has already expired",
        statusCode: 409,
      };
    case "event_not_found":
      return {
        code: "EVENT_NOT_FOUND",
        error: "Event not found",
        statusCode: 404,
      };
    case "capacity_full":
    default:
      return null;
  }
}

/**
 * Computes capacity and registration availability metadata for an event.
 *
 * @param {Object} event
 * @param {Date|string|number} [now=new Date()]
 * @returns {{
 *   registrationStatus: "open" | "opening_soon" | "full" | "closed" | "completed" | "expired" | "draft",
 *   capacity: number | null,
 *   approvedCount: number,
 *   waitlistedCount: number,
 *   waitlistEnabled: boolean,
 *   remainingCapacity: number | null,
 *   isFull: boolean,
 * }}
 */
export function getEventRegistrationStatus(event, now = new Date()) {
  const hasCapacity = event?.capacity !== null && event?.capacity !== undefined;
  const rawCapacity = hasCapacity ? Number(event.capacity) : null;
  const capacity = Number.isFinite(rawCapacity) ? rawCapacity : null;
  const approvedCount = Math.max(0, Number(event?.approvedCount ?? 0) || 0);
  const waitlistedCount = Math.max(0, Number(event?.waitlistedCount ?? 0) || 0);
  const waitlistEnabled = event?.waitlistEnabled !== false;
  const remainingCapacity =
    capacity !== null ? Math.max(0, capacity - approvedCount) : null;
  const isFull = Boolean(capacity !== null && approvedCount >= capacity);

  if (!event) {
    return {
      registrationStatus: "closed",
      capacity: null,
      approvedCount: 0,
      waitlistedCount: 0,
      waitlistEnabled: false,
      remainingCapacity: null,
      isFull: false,
    };
  }

  return {
    registrationStatus: getRegistrationStatus(event, now),
    capacity,
    approvedCount,
    waitlistedCount,
    waitlistEnabled,
    remainingCapacity,
    isFull,
  };
}

export default {
  isEventExpired,
  isEventRegistrationOpen,
  isEventPubliclyVisible,
  getRegistrationStatus,
  getRegistrationStatusDetails,
  getEventRegistrationRejectionReason,
  getWaitlistPromotionRejectionReason,
  getEventRegistrationStatus,
};
