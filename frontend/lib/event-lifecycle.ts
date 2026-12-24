/**
 * event-lifecycle.ts
 *
 * Frontend lifecycle and expiration evaluation helpers. Registration status
 * rules live in registration-status.js so every frontend consumer shares one
 * implementation; this module re-exports the typed helpers.
 */

import {
  getRegistrationStatus,
  getRegistrationStatusDetails,
} from "./registration-status.js";

export {
  EVENT_REGISTRATION_STATUSES,
  getRegistrationStatus,
  getRegistrationStatusDetails,
  getWaitlistPromotionEligibility,
} from "./registration-status.js";
export type {
  EventRegistrationStatus,
  RegistrationStatusDetails,
  WaitlistPromotionEligibility,
} from "./registration-status.js";

export type EventLifecycleStatus = "draft" | "open" | "closed" | "completed";

export type EventLike = {
  status?: string | null;
  date?: string | Date | null;
  registrationOpensAt?: string | Date | null;
  registrationDeadline?: string | Date | null;
  capacity?: number | null;
  approvedCount?: number | null;
  waitlistedCount?: number | null;
  waitlistEnabled?: boolean | null;
};

/**
 * Checks if an event has expired based on its date.
 * Missing, null, or invalid dates are treated as expired/non-registerable.
 */
export function isEventExpired(event?: EventLike | null, now = new Date()): boolean {
  if (!event || !event.date) {
    return true;
  }
  const eventDate = event.date instanceof Date ? event.date : new Date(event.date);
  if (Number.isNaN(eventDate.getTime())) {
    return true;
  }
  const refTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return eventDate.getTime() <= refTime;
}

/**
 * Checks if an event is currently open for registration.
 */
export function isEventRegistrationOpen(
  event?: EventLike | null,
  now = new Date(),
): boolean {
  if (!event) return false;
  return getRegistrationStatus(event, now) === "open";
}

/**
 * Checks if an event should be publicly visible in catalog / directory listings.
 */
export function isEventPubliclyVisible(
  event?: EventLike | null,
  now = new Date(),
): boolean {
  if (!event) return false;
  const status = getRegistrationStatus(event, now);
  return !["draft", "closed", "completed", "expired"].includes(status);
}

export function getRegistrationStatusReason(
  event?: EventLike | null,
  now = new Date(),
): string | null {
  return getRegistrationStatusDetails(event, now).reason;
}
