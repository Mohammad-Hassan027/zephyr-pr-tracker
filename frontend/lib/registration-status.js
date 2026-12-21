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

function toTimestamp(value) {
  if (value === null || value === undefined || value === "") {
    return { state: "missing", ms: null };
  }
  const parsed = value instanceof Date ? value : new Date(value);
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
  const deadline = toTimestamp(event.registrationDeadline);
  const eventDate = toTimestamp(event.date);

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

module.exports = {
  EVENT_REGISTRATION_STATUSES,
  getRegistrationStatus,
  getRegistrationStatusDetails,
};
