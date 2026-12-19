"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "@/lib/icons";
import {
  getAdminEventStateDisplay,
  getAvailableLifecycleActions,
  type EventLifecycleAction,
} from "@/lib/admin-event-lifecycle";
import type { EventItem, EventStat } from "./admin-dashboard.types";

interface AdminEventsPanelProps {
  events: EventItem[];
  stats: Record<string, number>;
  eventStatsMap?: Record<string, EventStat>;
  isFetchingEvents?: boolean;
  busyEventId?: string | null;
  busyEventAction?: string | null;
  lifecycleFeedback?: { type: "success" | "error"; text: string } | null;
  onDismissLifecycleFeedback?: () => void;
  postCreateFeedback?: {
    name: string;
    slug: string;
    clubSlug: string;
    eventPageUrl: string;
    registrationUrl: string;
  } | null;
  onDismissPostCreateFeedback?: () => void;
  clubSlug?: string;
  onOpenCreateEvent: () => void;
  onOpenEditEvent: (ev: EventItem) => void;
  onOpenDuplicateEvent: (ev: EventItem) => void;
  onOpenCapacityOverride?: (ev: EventItem) => void;
  onDeleteEvent: (id?: string, name?: string) => void;
  onLifecycleAction?: (ev: EventItem, action: EventLifecycleAction) => void;
  onToggleWaitlist?: (ev: EventItem, nextEnabled: boolean) => void;
}

const ACTION_BUTTON_CLASSES: Record<string, string> = {
  brand:
    "inline-flex min-h-9 items-center justify-center rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-medium text-white shadow-subtle transition hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-50",
  emerald:
    "inline-flex min-h-9 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50",
  amber:
    "inline-flex min-h-9 items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 transition hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50",
  indigo:
    "inline-flex min-h-9 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-800 transition hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50",
  neutral:
    "inline-flex min-h-9 items-center justify-center rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:cursor-not-allowed disabled:opacity-50",
};

export function AdminEventsPanel({
  events,
  stats,
  eventStatsMap = {},
  isFetchingEvents = false,
  busyEventId = null,
  busyEventAction = null,
  lifecycleFeedback = null,
  onDismissLifecycleFeedback,
  postCreateFeedback = null,
  onDismissPostCreateFeedback,
  clubSlug = "",
  onOpenCreateEvent,
  onOpenEditEvent,
  onOpenDuplicateEvent,
  onOpenCapacityOverride,
  onDeleteEvent,
  onLifecycleAction,
  onToggleWaitlist,
}: AdminEventsPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");

  async function copyShareUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setCopyError("");
      window.setTimeout(
        () => setCopiedUrl((current) => (current === url ? null : current)),
        2000,
      );
    } catch {
      setCopyError(
        "Clipboard access failed. Select the URL to copy it manually.",
      );
    }
  }

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.name.toLowerCase().includes(q) ||
        ev.slug.toLowerCase().includes(q) ||
        (ev.venue || "").toLowerCase().includes(q) ||
        (ev.status || "").toLowerCase().includes(q),
    );
  }, [events, searchQuery]);

  return (
    <section className="surface-card space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-zinc-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill-chip">Event Catalog</span>
            {isFetchingEvents && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400">
                <RefreshCw
                  size={10}
                  className="animate-spin"
                  aria-hidden="true"
                />
                Syncing…
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-sm font-semibold uppercase tracking-wider text-zinc-900">
            Active Events &amp; Capacities ({events.length})
          </h2>
          <p className="text-xs text-zinc-500">
            Manage event lifecycle statuses, waitlists, fees, seat limits, and
            capacity overrides.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateEvent}
          className="btn-primary shrink-0 px-3.5 py-2 text-xs font-medium"
        >
          <Plus size={14} className="shrink-0" aria-hidden="true" />
          Publish Event
        </button>
      </div>

      {lifecycleFeedback && (
        <div
          role={lifecycleFeedback.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            lifecycleFeedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          <span>{lifecycleFeedback.text}</span>
          {onDismissLifecycleFeedback && (
            <button
              type="button"
              onClick={onDismissLifecycleFeedback}
              aria-label="Dismiss status message"
              className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {postCreateFeedback && (
        <div
          role="status"
          aria-labelledby="event-published-heading"
          className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-950 sm:p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 id="event-published-heading" className="font-semibold">
                “{postCreateFeedback.name}” is published
              </h3>
              <a
                href={postCreateFeedback.eventPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
              >
                View public page
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
            {onDismissPostCreateFeedback && (
              <button
                type="button"
                onClick={onDismissPostCreateFeedback}
                aria-label="Dismiss published event links"
                className="shrink-0 rounded p-1 text-emerald-800 hover:bg-emerald-100"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {(
              [
                ["Event page URL", postCreateFeedback.eventPageUrl],
                ["Direct registration URL", postCreateFeedback.registrationUrl],
              ] as const
            ).map(([label, url]) => (
              <div
                key={label}
                className="flex min-w-0 items-center gap-2 rounded border border-emerald-200/80 bg-white/80 p-2"
              >
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-medium uppercase text-emerald-800">
                    {label}
                  </span>
                  <code className="block break-all text-[10px] text-zinc-700">
                    {url}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => void copyShareUrl(url)}
                  aria-label={
                    copiedUrl === url
                      ? `${label} copied`
                      : `Copy ${label.toLowerCase()}`
                  }
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded border border-zinc-200 bg-white px-2 text-[10px] font-medium text-zinc-700 hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  {copiedUrl === url ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                  <span>{copiedUrl === url ? "Copied" : "Copy"}</span>
                </button>
              </div>
            ))}
          </div>
          <p
            aria-live="polite"
            className="min-h-4 text-[10px] text-emerald-800"
          >
            {copyError || (copiedUrl ? "Copied to clipboard." : "")}
          </p>
        </div>
      )}

      {events.length > 3 && (
        <div className="relative max-w-sm">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter events by title, slug, venue, or status…"
            className="field-input pl-8 text-xs"
            aria-label="Filter events"
          />
        </div>
      )}

      {events.length === 0 ? (
        <div className="space-y-3 rounded-lg border border-dashed border-zinc-200 p-8 text-center">
          <p className="text-xs text-zinc-500">
            No events published yet. Create your first event to open
            registrations.
          </p>
          <button
            type="button"
            onClick={onOpenCreateEvent}
            className="btn-primary px-4 py-2 text-xs"
          >
            <Plus size={14} aria-hidden="true" />
            Publish First Event
          </button>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-400">
          No events match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEvents.map((e) => {
            const statItem =
              eventStatsMap[e.slug] ||
              (e._id ? eventStatsMap[e._id] : undefined);
            const registeredCount =
              e.approvedCount ??
              stats[e.slug] ??
              (e._id ? stats[e._id] : 0) ??
              0;
            const waitlistedCount =
              e.waitlistedCount ?? statItem?.waitlistedCount ?? 0;
            const hasCap = e.capacity !== null && e.capacity !== undefined;
            const capacity = hasCap ? Number(e.capacity) : null;
            const remaining =
              capacity !== null
                ? Math.max(0, capacity - registeredCount)
                : null;
            const isFull = capacity !== null && registeredCount >= capacity;
            const fillPercent =
              capacity !== null && capacity > 0
                ? Math.min(100, Math.round((registeredCount / capacity) * 100))
                : capacity === 0
                  ? 100
                  : null;

            const stateDisplay = getAdminEventStateDisplay({
              ...e,
              waitlistedCount,
            });
            const lifecycleActions = getAvailableLifecycleActions(e);
            const isEventBusy = Boolean(e._id && busyEventId === e._id);

            return (
              <div
                key={e._id || e.slug}
                data-event-slug={e.slug}
                className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/60 p-4 transition hover:border-zinc-300"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words font-sans text-sm font-bold text-zinc-900">
                        {e.name}
                      </span>
                      <span className="min-w-0 break-all font-mono text-[11px] text-zinc-400">
                        /{e.slug}
                      </span>
                      {e.status === "open" &&
                        stateDisplay.registrationStatus !== "expired" &&
                        clubSlug && (
                        <a
                          href={`/events/${encodeURIComponent(e.slug)}?club=${encodeURIComponent(clubSlug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-900"
                        >
                          View public page
                          <ExternalLink size={10} aria-hidden="true" />
                        </a>
                      )}
                      <span className={stateDisplay.lifecycleBadge.badgeClass}>
                        {stateDisplay.lifecycleBadge.label}
                      </span>
                      <span
                        title={stateDisplay.registrationStateBadge.detail}
                        className={
                          stateDisplay.registrationStateBadge.badgeClass
                        }
                      >
                        {stateDisplay.registrationStateBadge.label}
                      </span>
                      {isFull && stateDisplay.registrationStatus !== "full" && (
                        <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-700">
                          Full
                        </span>
                      )}
                      <span className={stateDisplay.waitlistBadge.badgeClass}>
                        {stateDisplay.waitlistBadge.label}
                      </span>
                      {waitlistedCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-700">
                          <Users size={10} aria-hidden="true" />
                          {waitlistedCount} waitlisted
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-500">
                      <span className="rounded border border-brand-200/60 bg-brand-50 px-1.5 py-0.5 font-semibold text-brand-700">
                        {e.fee ? `₹${e.fee}` : "Free"}
                      </span>
                      {e.venue && (
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <MapPin
                            size={11}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 break-words">{e.venue}</span>
                        </span>
                      )}
                      {e.date ? (
                        <span className="inline-flex items-center gap-1">
                          <Calendar
                            size={11}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span>{new Date(e.date).toLocaleDateString()}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <AlertTriangle
                            size={11}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span>No date set</span>
                        </span>
                      )}
                    </div>
                    {e.description && (
                      <p className="mt-1 line-clamp-2 max-w-xl font-sans text-xs text-zinc-500">
                        {e.description}
                      </p>
                    )}
                  </div>

                  <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:shrink-0 sm:flex sm:flex-wrap sm:items-center">
                    {onOpenCapacityOverride && (
                      <button
                        type="button"
                        onClick={() => onOpenCapacityOverride(e)}
                        className="btn-secondary inline-flex min-w-0 items-center justify-center gap-1 px-2.5 py-2 text-xs"
                      >
                        <SlidersHorizontal size={12} aria-hidden="true" />
                        <span>Capacity</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenEditEvent(e)}
                      className="btn-secondary min-w-0 px-2.5 py-2 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenDuplicateEvent(e)}
                      className="btn-secondary inline-flex min-w-0 items-center justify-center gap-1 px-2.5 py-2 text-xs"
                    >
                      <Copy size={12} aria-hidden="true" />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEvent(e._id, e.name)}
                      className="inline-flex min-h-10 min-w-0 items-center justify-center rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Capacity Progress Bar */}
                <div className="rounded-lg border border-zinc-200/80 bg-white p-3">
                  <div className="mb-1.5 flex flex-col gap-1 font-mono text-xs min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                    <span className="min-w-0 break-words text-zinc-600">
                      Approved:{" "}
                      <strong className="text-zinc-900">
                        {registeredCount}
                      </strong>
                      {capacity !== null
                        ? ` / ${capacity} (${remaining} remaining)`
                        : " (Unlimited)"}
                    </span>
                    {fillPercent !== null && (
                      <span
                        className={`font-semibold ${
                          fillPercent >= 90
                            ? "text-rose-600"
                            : fillPercent >= 70
                              ? "text-amber-600"
                              : "text-emerald-600"
                        }`}
                      >
                        {fillPercent}% capacity
                      </span>
                    )}
                  </div>
                  {capacity !== null && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className={`h-full transition-all duration-500 ${
                          fillPercent! >= 90
                            ? "bg-rose-500"
                            : fillPercent! >= 70
                              ? "bg-amber-500"
                              : "bg-brand-600"
                        }`}
                        style={{ width: `${fillPercent}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Lifecycle & Waitlist Controls */}
                {(onLifecycleAction || onToggleWaitlist) && (
                  <div className="flex flex-col gap-3 rounded-lg border border-zinc-200/80 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    {onToggleWaitlist && (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={stateDisplay.waitlistEnabled}
                          aria-label={`Waitlist for ${e.name}`}
                          disabled={!e._id || isEventBusy}
                          onClick={() =>
                            onToggleWaitlist(e, !stateDisplay.waitlistEnabled)
                          }
                          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span
                            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                              stateDisplay.waitlistEnabled
                                ? "bg-purple-600"
                                : "bg-zinc-300"
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                stateDisplay.waitlistEnabled
                                  ? "translate-x-3.5"
                                  : "translate-x-0.5"
                              }`}
                            />
                          </span>
                          <span>
                            {isEventBusy &&
                            busyEventAction === "toggle_waitlist"
                              ? "Updating Waitlist…"
                              : stateDisplay.waitlistEnabled
                                ? "Waitlist On"
                                : "Waitlist Off"}
                          </span>
                        </button>

                        {!stateDisplay.waitlistEnabled &&
                          waitlistedCount > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-700">
                              <AlertTriangle size={11} aria-hidden="true" />
                              {waitlistedCount} existing waitlisted
                            </span>
                          )}
                      </div>
                    )}

                    {onLifecycleAction && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {lifecycleActions.map((item) => {
                          const isThisActionBusy =
                            isEventBusy && busyEventAction === item.action;
                          return (
                            <button
                              key={item.action}
                              type="button"
                              disabled={!e._id || isEventBusy}
                              onClick={() => onLifecycleAction(e, item.action)}
                              className={
                                ACTION_BUTTON_CLASSES[item.tone] ||
                                ACTION_BUTTON_CLASSES.neutral
                              }
                            >
                              {isThisActionBusy ? "Updating…" : item.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
