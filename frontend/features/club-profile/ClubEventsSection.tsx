"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "@/lib/icons";
import type { DiscoveryEvent } from "@/lib/events-directory";
import { EventCard } from "@/features/events-directory/EventCard";

type EventFilterKey = "all" | "open" | "opening_soon" | "full" | "closed";

interface ClubEventsSectionProps {
  events: DiscoveryEvent[];
  chapterShortName: string;
}

export function ClubEventsSection({
  events,
  chapterShortName,
}: ClubEventsSectionProps) {
  const [filter, setFilter] = useState<EventFilterKey>("all");
  const [search, setSearch] = useState("");

  const counts = useMemo(() => {
    const open = events.filter((ev) => ev.registrationStatus === "open").length;
    const openingSoon = events.filter(
      (ev) => ev.registrationStatus === "opening_soon",
    ).length;
    const full = events.filter((ev) => ev.registrationStatus === "full").length;
    const closed = events.filter((ev) =>
      ["closed", "completed", "expired"].includes(ev.registrationStatus),
    ).length;
    return { open, openingSoon, full, closed };
  }, [events]);

  const allFilterTabs: Array<{
    key: EventFilterKey;
    label: string;
    count: number;
  }> = [
    { key: "all", label: "All", count: events.length },
    { key: "open", label: "Open Now", count: counts.open },
    { key: "opening_soon", label: "Opening Soon", count: counts.openingSoon },
    { key: "full", label: "Full / Waitlist", count: counts.full },
    { key: "closed", label: "Closed / Past", count: counts.closed },
  ];
  const filterTabs = allFilterTabs.filter(
    (tab) => tab.key === "all" || tab.count > 0,
  );

  const visibleEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (filter === "open" && ev.registrationStatus !== "open") return false;
      if (filter === "opening_soon" && ev.registrationStatus !== "opening_soon") {
        return false;
      }
      if (filter === "full" && ev.registrationStatus !== "full") return false;
      if (
        filter === "closed" &&
        !["closed", "completed", "expired"].includes(ev.registrationStatus)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        ev.name.toLowerCase().includes(q) ||
        (ev.description && ev.description.toLowerCase().includes(q)) ||
        (ev.venue && ev.venue.toLowerCase().includes(q)) ||
        (ev.category && ev.category.toLowerCase().includes(q))
      );
    });
  }, [events, filter, search]);

  return (
    <section aria-labelledby="hosted-events-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="hosted-events-heading"
            className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink"
          >
            Hosted Events ({events.length})
          </h2>
          <p className="text-xs text-zinc-600">
            Browse competitions, workshops, and sessions run by {chapterShortName}.
          </p>
        </div>

        <Link
          href={`/events?chapter=${encodeURIComponent(chapterShortName)}`}
          className="font-mono text-xs font-bold text-accent hover:underline"
        >
          Filter in Events Directory →
        </Link>
      </div>

      {events.length > 0 && (filterTabs.length > 1 || events.length >= 3) && (
        <div className="surface-card flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Filter hosted events by status"
            className="flex flex-wrap items-center gap-1.5"
          >
            {filterTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-ink/20 bg-canvas text-ink hover:border-ink hover:bg-sand"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded px-1 text-[10px] ${
                      active ? "bg-white/20 text-white" : "bg-ink/10 text-ink"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {events.length >= 3 && (
            <div className="relative w-full sm:w-64">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search chapter events..."
                aria-label={`Search events hosted by ${chapterShortName}`}
                className="field-input min-h-9 pl-8 pr-8 text-xs"
              />
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear event search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-ink"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {events.length === 0 ? (
        <div className="brutal-card bg-card p-8 text-center">
          <p className="text-sm font-bold text-ink">
            No events listed for this chapter yet.
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Check back soon or browse events hosted by other Zephyr chapters.
          </p>
          <Link href="/events" className="btn-secondary mt-4 text-xs">
            Browse All Events
          </Link>
        </div>
      ) : visibleEvents.length === 0 ? (
        <div className="brutal-card bg-card p-8 text-center">
          <p className="text-sm font-bold text-ink">
            No matching events for your current filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setSearch("");
            }}
            className="btn-secondary mt-4 text-xs"
          >
            Reset Event Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visibleEvents.map((ev) => (
            <EventCard key={ev.slug} event={ev} />
          ))}
        </div>
      )}
    </section>
  );
}
