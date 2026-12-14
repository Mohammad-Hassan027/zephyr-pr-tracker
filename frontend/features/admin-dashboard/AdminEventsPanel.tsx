"use client";

import { useMemo, useState } from "react";
import { Calendar, MapPin, Plus, Search, SlidersHorizontal, Users } from "@/lib/icons";
import type { EventItem, EventStat } from "./admin-dashboard.types";

interface AdminEventsPanelProps {
  events: EventItem[];
  stats: Record<string, number>;
  eventStatsMap?: Record<string, EventStat>;
  onOpenCreateEvent: () => void;
  onOpenEditEvent: (ev: EventItem) => void;
  onOpenCapacityOverride?: (ev: EventItem) => void;
  onDeleteEvent: (id?: string, name?: string) => void;
}

export function AdminEventsPanel({
  events,
  stats,
  eventStatsMap = {},
  onOpenCreateEvent,
  onOpenEditEvent,
  onOpenCapacityOverride,
  onDeleteEvent,
}: AdminEventsPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.name.toLowerCase().includes(q) ||
        ev.slug.toLowerCase().includes(q) ||
        (ev.venue || "").toLowerCase().includes(q),
    );
  }, [events, searchQuery]);

  return (
    <section className="surface-card space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-zinc-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="pill-chip">Event Catalog</span>
          <h2 className="mt-1.5 text-sm font-semibold uppercase tracking-wider text-zinc-900">
            Active Events &amp; Capacities ({events.length})
          </h2>
          <p className="text-xs text-zinc-500">
            Configure fees, seat limits, waitlists, and capacity overrides for published events.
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
            placeholder="Filter events by title, slug, or venue…"
            className="field-input pl-8 text-xs"
            aria-label="Filter events"
          />
        </div>
      )}

      {events.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 p-8 text-center space-y-3">
          <p className="text-xs text-zinc-500">
            No events published yet. Create your first event to open registrations.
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
              eventStatsMap[e.slug] || (e._id ? eventStatsMap[e._id] : undefined);
            const registeredCount =
              e.approvedCount ?? stats[e.slug] ?? (e._id ? stats[e._id] : 0) ?? 0;
            const waitlistedCount =
              e.waitlistedCount ?? statItem?.waitlistedCount ?? 0;
            const hasCap = e.capacity !== null && e.capacity !== undefined;
            const capacity = hasCap ? Number(e.capacity) : null;
            const remaining =
              capacity !== null ? Math.max(0, capacity - registeredCount) : null;
            const isFull = capacity !== null && registeredCount >= capacity;
            const fillPercent =
              capacity !== null && capacity > 0
                ? Math.min(100, Math.round((registeredCount / capacity) * 100))
                : capacity === 0
                  ? 100
                  : null;

            return (
              <div
                key={e.slug}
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
                      {isFull && (
                        <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-700">
                          Full
                        </span>
                      )}
                      {waitlistedCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-700">
                          <Users size={10} aria-hidden="true" />
                          {waitlistedCount} waitlisted
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-500">
                      <span className="rounded border border-brand-200/60 bg-brand-50 px-1.5 py-0.5 font-semibold text-brand-700">
                        {e.fee ? `₹${e.fee}` : "Free"}
                      </span>
                      {e.venue && (
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <MapPin size={11} className="shrink-0" aria-hidden="true" />
                          <span className="min-w-0 break-words">{e.venue}</span>
                        </span>
                      )}
                      {e.date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={11} className="shrink-0" aria-hidden="true" />
                          <span>{new Date(e.date).toLocaleDateString()}</span>
                        </span>
                      )}
                    </div>
                    {e.description && (
                      <p className="mt-1 line-clamp-2 max-w-xl font-sans text-xs text-zinc-500">
                        {e.description}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 sm:flex sm:shrink-0 sm:items-center">
                    {onOpenCapacityOverride && (
                      <button
                        type="button"
                        onClick={() => onOpenCapacityOverride(e)}
                        className="btn-secondary inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs"
                      >
                        <SlidersHorizontal size={12} aria-hidden="true" />
                        <span>Capacity</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenEditEvent(e)}
                      className="btn-secondary px-2.5 py-2 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEvent(e._id, e.name)}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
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
                      <strong className="text-zinc-900">{registeredCount}</strong>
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
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
