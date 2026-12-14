import type { QueryClient } from "@tanstack/react-query";
import type { EventItem } from "@/features/admin-dashboard/admin-dashboard.types";

export type EventLifecycleStatus = "draft" | "open" | "closed" | "completed";
export type EventLifecycleAction =
  | "publish"
  | "reopen"
  | "close"
  | "complete"
  | "draft";
export type EventMutationAction = EventLifecycleAction | "toggle_waitlist";

export type EventStateBadge = {
  label: string;
  tone: string;
  badgeClass: string;
  detail?: string;
};

export type AvailableLifecycleAction = {
  action: EventLifecycleAction;
  label: string;
  shortLabel: string;
  tone: "brand" | "amber" | "indigo" | "emerald" | "neutral";
};

export type EventActionConfirmationSpec = {
  requiresConfirmation: boolean;
  action: EventMutationAction;
  title: string;
  description: string;
  confirmLabel: string;
  severity: "info" | "warning" | "danger";
  warnings: string[];
};

export const VALID_LIFECYCLE_STATUSES: readonly EventLifecycleStatus[];
export const EVENT_MUTATION_QUERY_KEYS: ReadonlyArray<readonly string[]>;

export function normalizeLifecycleStatus(rawStatus?: string | null): EventLifecycleStatus;

export function getAdminEventStateDisplay(event: EventItem): {
  lifecycleStatus: EventLifecycleStatus;
  lifecycleBadge: EventStateBadge;
  registrationStatus: string;
  registrationStateBadge: EventStateBadge;
  waitlistEnabled: boolean;
  waitlistedCount: number;
  waitlistBadge: EventStateBadge;
};

export function getAvailableLifecycleActions(
  event: EventItem,
): AvailableLifecycleAction[];

export function buildEventMutationRequest(
  eventId: string,
  action: EventMutationAction,
  payload?: { waitlistEnabled?: boolean },
): {
  url: string;
  init: RequestInit;
};

export function getWaitlistDisableWarning(waitlistedCount?: number | null): string | null;

export function getEventActionConfirmationSpec(
  event: EventItem,
  action: EventMutationAction,
  payload?: { waitlistEnabled?: boolean },
): EventActionConfirmationSpec;

export function applyOptimisticEventMutation(
  events: EventItem[] | undefined,
  eventId: string,
  action: EventMutationAction,
  payload?: { waitlistEnabled?: boolean },
): EventItem[] | undefined;

export function invalidateEventMutationQueries(
  queryClient: Pick<QueryClient, "invalidateQueries">,
): Promise<void[]>;

export function executeAdminEventMutation(params: {
  queryClient: Pick<QueryClient, "cancelQueries" | "getQueryData" | "setQueryData" | "invalidateQueries">;
  fetchImpl?: typeof fetch;
  event: EventItem;
  action: EventMutationAction;
  payload?: { waitlistEnabled?: boolean };
}): Promise<{
  ok: boolean;
  error: string | null;
  message: string | null;
  event: EventItem | null;
}>;
