import type { EventItem, EventRegistrationStatus } from "./api/types";

export type EventDetailState = {
  found: boolean;
  name: string;
  slug: string;
  clubName: string;
  clubSlug: string;
  hasValidDate: boolean;
  isoDate: string | null;
  venueLabel: string;
  feeAmount: number;
  isFree: boolean;
  feeLabel: string;
  hasCapacityLimit: boolean;
  capacity: number | null;
  approvedCount: number;
  waitlistedCount: number;
  waitlistEnabled: boolean;
  remainingSpots: number | null;
  capacityPercentage: number;
  capacityLabel: string;
  descriptionText: string;
  registrationStatus: EventRegistrationStatus;
  registrationStatusLabel: string;
  registrationStatusDescription: string;
  canRegister: boolean;
  canJoinWaitlist: boolean;
  ctaLabel: string;
  preservedReferralCode: string;
  registerHref: string;
};

export function getEventDetailState(params: {
  event: EventItem | null | undefined;
  referralCode?: string;
  clubSlugFallback?: string;
  now?: Date | string | number;
}): EventDetailState;
