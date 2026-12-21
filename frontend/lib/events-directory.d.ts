import type { EventItem, EventRegistrationStatus } from "./api/types";

export type EventTypeOption =
  | "Competition"
  | "Workshop"
  | "Fest"
  | "Social"
  | "Other";

export type EventCategoryOption =
  | "Technology"
  | "Sports"
  | "Gaming"
  | "Culture"
  | "Business"
  | "Creative"
  | "Other";

export type EventFormatOption = "Online" | "Offline" | "Hybrid";
export type EventStatusFilterOption = "open" | "opening_soon" | "full" | "closed";
export type FeeFilterOption = "all" | "free" | "paid";
export type DateFilterOption = "upcoming" | "this_week" | "this_month";
export type SortOption =
  | "recommended"
  | "soonest"
  | "price_asc"
  | "most_popular"
  | "newest";

export type AvailabilityBadgeState = {
  kind:
    | "open"
    | "limited"
    | "closing_soon"
    | "waitlist"
    | "sold_out"
    | "closed"
    | "draft"
    | "opening_soon";
  tone: "emerald" | "amber" | "purple" | "rose" | "zinc";
  label: string;
  spotsLabel: string | null;
  srLabel: string;
  isClosingSoon: boolean;
};

export type DiscoveryEvent = {
  id: string;
  name: string;
  shortTitle?: string;
  slug: string;
  clubName: string;
  clubSlug: string;
  clubHref: string | null;
  chapters: string[];
  eventType: EventTypeOption;
  category: EventCategoryOption;
  format: EventFormatOption | null;
  description: string | null;
  hasDescription: boolean;
  descriptionText: string;
  isoDate: string | null;
  formattedDate: string | null;
  formattedTime: string | null;
  venue: string | null;
  venueLabel: string;
  mapLink?: string | null;
  feeAmount: number;
  isFree: boolean;
  feeLabel: string;
  prizeLabel: string | null;
  teamSizeLabel: string | null;
  eligibilityText?: string | null;
  requiredMaterialsText?: string | null;
  rulesUrl?: string | null;
  bannerUrl?: string | null;
  bannerAlt?: string | null;
  registrationDeadlineIso: string | null;
  expectationsText: string | null;
  rulesText: string | null;
  perksText: string | null;
  contactInfoText: string | null;
  featured?: boolean;
  sortPriority?: number;
  editionYear?: number;
  confirmationStatus?: "confirmed_2027" | "pending_2027" | "historical_2026";
  hasCapacityLimit: boolean;
  capacity: number | null;
  approvedCount: number;
  waitlistedCount: number;
  waitlistEnabled: boolean;
  remainingSpots: number | null;
  capacityPercentage: number;
  registrationStatus: EventRegistrationStatus;
  availability: AvailabilityBadgeState;
  canRegister: boolean;
  canJoinWaitlist: boolean;
  ctaLabel: string;
  registerHref: string;
  detailHref: string;
  hasPopularityData: boolean;
  popularityScore: number;
};

export type EventDirectoryFilters = {
  query: string;
  eventTypes: EventTypeOption[];
  categories: EventCategoryOption[];
  formats: EventFormatOption[];
  chapters: string[];
  statuses: EventStatusFilterOption[];
  fee: FeeFilterOption;
  dateRange: DateFilterOption;
};

export const EVENT_TYPES: EventTypeOption[];
export const EVENT_CATEGORIES: EventCategoryOption[];
export const EVENT_FORMATS: EventFormatOption[];
export const STATUS_FILTERS: EventStatusFilterOption[];
export const FEE_FILTERS: FeeFilterOption[];
export const DATE_FILTERS: DateFilterOption[];
export const SORT_OPTIONS: SortOption[];

export function resolveEventType(event: Partial<EventItem>): EventTypeOption;
export function resolveEventCategory(
  event: Partial<EventItem>,
): EventCategoryOption;
export function resolveEventFormat(
  event: Partial<EventItem>,
): EventFormatOption | null;
export function resolveEventTime(event: Partial<EventItem>): string | null;
export function formatShortDate(isoDate: string | null): string | null;
export function toDiscoveryEvent(
  event: EventItem,
  now?: Date | string | number,
): DiscoveryEvent;
export function getEventChapterOptions(events: DiscoveryEvent[]): string[];
export function createDefaultFilters(): EventDirectoryFilters;
export function countActiveFilters(filters: EventDirectoryFilters): number;
export function matchesDateFilter(
  isoDate: string | null,
  dateRange: DateFilterOption,
  now?: Date | string | number,
): boolean;
export function filterAndSortEvents(
  discoveryEvents: DiscoveryEvent[],
  filters?: EventDirectoryFilters,
  sortBy?: SortOption,
  now?: Date | string | number,
): DiscoveryEvent[];
export function hasRegistrationPopularityData(events: EventItem[]): boolean;
