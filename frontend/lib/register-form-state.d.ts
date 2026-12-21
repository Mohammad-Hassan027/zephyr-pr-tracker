import type { EventItem } from "./api/events";
import type { EventRegistrationStatus } from "./registration-status";

export function normalizeReferralCode(referralCode?: string | null): string;

export function isEventAtCapacity(event: EventItem): boolean;

export function getRegistrationFormState(params: {
  events: EventItem[];
  selectedEventSlug?: string;
  referralCode?: string;
  initialEventSlug?: string;
  isEventOpen: (event: EventItem) => boolean;
  now?: Date | string | number;
}): {
  registerableEvents: EventItem[];
  openingSoonEvents: EventItem[];
  hasOpenEvents: boolean;
  selectedEvent: EventItem | null;
  selectedEventStatus: EventRegistrationStatus | null;
  isSelectedEventFull: boolean;
  isSelectedEventWaitlist: boolean;
  requestedEventStatus: EventRegistrationStatus | null;
  requestedEventOpeningSoon: boolean;
  requestedEventWasClosed: boolean;
  preservedReferralCode: string;
  clubDirectoryHref: string;
  clubSelectorHref: string;
  canSubmit: boolean;
};
