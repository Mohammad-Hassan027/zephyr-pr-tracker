import type { EventItem } from "./api/events";

export function normalizeReferralCode(referralCode?: string | null): string;

export function isEventAtCapacity(event: EventItem): boolean;

export function getRegistrationFormState(params: {
  events: EventItem[];
  selectedEventSlug?: string;
  referralCode?: string;
  initialEventSlug?: string;
  isEventOpen: (event: EventItem) => boolean;
}): {
  registerableEvents: EventItem[];
  hasOpenEvents: boolean;
  selectedEvent: EventItem | null;
  isSelectedEventFull: boolean;
  isSelectedEventWaitlist: boolean;
  requestedEventWasClosed: boolean;
  preservedReferralCode: string;
  clubDirectoryHref: string;
  clubSelectorHref: string;
  canSubmit: boolean;
};
