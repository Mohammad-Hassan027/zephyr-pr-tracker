export type EventRegistrationStatus =
  | "draft"
  | "opening_soon"
  | "open"
  | "full"
  | "closed"
  | "expired"
  | "completed";

export type RegistrationStatusEventLike = {
  status?: string | null;
  date?: string | Date | null;
  registrationOpensAt?: string | Date | null;
  registrationDeadline?: string | Date | null;
  capacity?: number | null;
  approvedCount?: number | null;
  waitlistedCount?: number | null;
  waitlistEnabled?: boolean | null;
};

export type RegistrationStatusDetails = {
  status: EventRegistrationStatus;
  reason: string | null;
};

export type WaitlistPromotionEligibility = {
  eligible: boolean;
  status: EventRegistrationStatus;
  reason: string | null;
  code: string | null;
  label: string | null;
  message: string | null;
};

export const EVENT_REGISTRATION_STATUSES: EventRegistrationStatus[];

export function getRegistrationStatus(
  event: RegistrationStatusEventLike | null | undefined,
  now?: Date | string | number,
): EventRegistrationStatus;

export function getRegistrationStatusDetails(
  event: RegistrationStatusEventLike | null | undefined,
  now?: Date | string | number,
): RegistrationStatusDetails;

export function getWaitlistPromotionEligibility(
  event: RegistrationStatusEventLike | null | undefined,
  now?: Date | string | number,
): WaitlistPromotionEligibility;
