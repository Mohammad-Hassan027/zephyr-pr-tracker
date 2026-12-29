import type {
  CapacityHistoryEntry,
  EventRegistrationStatus,
} from "@/lib/api/types";

export type { CapacityHistoryEntry, EventRegistrationStatus };

export type Member = { _id?: string; name: string; code: string };

export type EventItem = {
  _id?: string;
  name: string;
  shortTitle?: string;
  slug: string;
  description?: string;
  venue?: string;
  mapLink?: string;
  fee?: number;
  date?: string | null;
  eventType?: string;
  category?: string;
  format?: string;
  chapters?: string[];
  eligibility?: string;
  requiredMaterials?: string;
  rulesUrl?: string;
  bannerUrl?: string;
  bannerAlt?: string;
  prize?: string;
  teamSize?: string;
  registrationDeadline?: string | null;
  expectations?: string;
  rules?: string;
  perks?: string;
  contactInfo?: string;
  featured?: boolean;
  sortPriority?: number;
  editionYear?: number;
  capacity?: number | null;
  approvedCount?: number;
  waitlistedCount?: number;
  waitlistEnabled?: boolean;
  status?: "draft" | "open" | "closed" | "completed";
  registrationStatus?: EventRegistrationStatus;
  remainingCapacity?: number | null;
  isFull?: boolean;
  capacityHistory?: CapacityHistoryEntry[];
};

export type EventStat = {
  eventId: string;
  name: string;
  slug: string;
  capacity: number | null;
  approvedCount?: number;
  remainingCapacity?: number | null;
  waitlistedCount?: number;
  waitlistEnabled?: boolean;
  isFull?: boolean;
  count: number;
};

export type ClubInfo = { name: string; slug: string; email: string };
