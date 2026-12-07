import type { CapacityHistoryEntry } from "@/lib/api/types";

export type { CapacityHistoryEntry };

export type Member = { _id?: string; name: string; code: string };

export type EventItem = {
  _id?: string;
  name: string;
  slug: string;
  description?: string;
  venue?: string;
  fee?: number;
  date?: string;
  capacity?: number | null;
  approvedCount?: number;
  waitlistedCount?: number;
  waitlistEnabled?: boolean;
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
