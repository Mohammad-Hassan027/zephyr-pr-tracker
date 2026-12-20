"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X, Calendar, MapPin, ArrowRight } from "@/lib/icons";
import type { ChapterProfile } from "@/lib/site-content";
import { formatFestivalCount } from "@/lib/site-content";

export type MergedClubEntry = ChapterProfile & {
  hasLiveClubAccount?: boolean;
  events: Array<{
    title: string;
    slug: string;
    date: string | null;
    venue?: string;
    fee?: number;
    description?: string;
    status?: string;
    capacity?: number | null;
    approvedCount?: number;
    waitlistedCount?: number;
    waitlistEnabled?: boolean;
  }>;
};

function formatEventDate(date: string | null) {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default function ClubsSearch({
  initialClubs,
  totalEvents,
  totalChapters,
  editionYear = 2027,
}: {
  initialClubs: MergedClubEntry[];
  totalEvents: number | null;
  totalChapters: number | null;
  editionYear?: number;
}) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const categories = useMemo(() => {
    const unique = new Set<string>();
    initialClubs.forEach((c) => {
      if (c.category) unique.add(c.category);
    });
    return ["all", ...Array.from(unique)];
  }, [initialClubs]);

  const filteredClubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialClubs.filter((c) => {
      if (selectedCategory !== "all" && c.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.events.some(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            (e.venue && e.venue.toLowerCase().includes(q)),
        )
      );
    });
  }, [initialClubs, search, selectedCategory]);

  return (
    <>
      {/* Editorial Clubs Directory Intro */}
      <section className="brutal-card bg-card p-5 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill-accent">Zephyr {editionYear} Chapters</span>
              <span
                className="font-mono text-xs text-zinc-600"
                aria-label={`${formatFestivalCount(totalChapters, "chapter", "Chapter count unavailable")} · ${formatFestivalCount(totalEvents, "event", "Event count unavailable")}`}
              >
                {formatFestivalCount(totalChapters, "chapter", "Chapter count unavailable")} ·{" "}
                {formatFestivalCount(totalEvents, "event", "Event count unavailable")}
              </span>
              <Link
                href="/events"
                className="font-mono text-xs font-bold text-accent hover:underline focus:outline-none focus:ring-2 focus:ring-accent/30 rounded"
              >
                Events Directory →
              </Link>
            </div>
            <h1 className="page-title mt-2">Chapters, Clubs &amp; Committees</h1>
            <p className="page-subtitle">
              Browse TCET professional student bodies and festival committees hosting competitions, workshops, and arenas across Zephyr {editionYear}.
            </p>
          </div>

          <div className="w-full shrink-0 sm:w-72">
            <div className="relative">
              <input
                type="text"
                placeholder="Search chapters, clubs, or events..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search chapters and clubs"
                className="field-input pl-8 text-xs"
              />
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-ink transition"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Category Filter Strip */}
        <div
          className="mt-5 flex flex-wrap gap-1.5 border-t border-ink/10 pt-4"
          role="group"
          aria-label="Filter chapters by category"
        >
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                  active
                    ? "border-ink bg-ink text-white"
                    : "border-ink/20 bg-canvas text-ink hover:border-ink hover:bg-sand"
                }`}
              >
                {cat === "all" ? "All Categories" : cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Bento Grid or Empty State */}
      {filteredClubs.length === 0 ? (
        <div className="brutal-card bg-card p-8 text-center sm:p-12">
          <p className="text-base font-bold text-ink">
            {search || selectedCategory !== "all"
              ? "No matching chapters or events found"
              : "No chapters published yet"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-zinc-600">
            Try clearing your search or selecting another category filter.
          </p>
          {(search || selectedCategory !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSelectedCategory("all");
              }}
              className="btn-secondary mt-4 text-xs"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredClubs.map((club, idx) => {
            const isLargeBento = idx === 0 && club.events.length >= 2;
            const liveOpenEvents = club.events.filter((e) => e.status === "open");

            return (
              <article
                key={club.slug}
                className={`brutal-card flex min-w-0 flex-col justify-between bg-card p-5 sm:p-6 ${
                  isLargeBento ? "md:col-span-2" : ""
                }`}
              >
                <div>
                  <div className="flex flex-col gap-2 min-[420px]:flex-row min-[420px]:items-start min-[420px]:justify-between">
                    <div className="min-w-0">
                      <span className="pill-chip mb-1.5">{club.category}</span>
                      <h2 className="min-w-0 break-words font-display text-xl font-bold tracking-tight text-ink">
                        <Link
                          href={`/clubs/${encodeURIComponent(club.slug)}`}
                          className="hover:text-accent hover:underline"
                        >
                          {club.name}
                        </Link>
                      </h2>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-zinc-500">
                        /clubs/{club.slug}
                      </p>
                    </div>
                    <span className="pill-chip shrink-0 self-start font-mono">
                      {club.events.length}{" "}
                      {club.events.length === 1 ? "event" : "events"}
                    </span>
                  </div>

                  {club.description && (
                    <p className="mt-3 text-xs leading-relaxed text-zinc-600 line-clamp-2">
                      {club.description}
                    </p>
                  )}

                  <div className="mt-4 space-y-2.5">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Hosted Events Preview
                    </p>
                    {club.events.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500">
                        No open events available right now.
                      </div>
                    ) : (
                      <div
                        className={`grid gap-2 ${
                          isLargeBento ? "sm:grid-cols-2" : "grid-cols-1"
                        }`}
                      >
                        {club.events.slice(0, isLargeBento ? 4 : 3).map((event) => {
                          const formattedDate = formatEventDate(event.date);
                          const hasCap =
                            event.capacity !== null && event.capacity !== undefined;
                          const approved = event.approvedCount ?? 0;
                          const remaining = hasCap
                            ? Math.max(0, Number(event.capacity) - approved)
                            : null;
                          const isFull = hasCap && remaining === 0;
                          return (
                            <Link
                              key={event.slug}
                              href={`/events/${encodeURIComponent(event.slug)}?club=${encodeURIComponent(club.slug)}`}
                              className="group block min-w-0 rounded-lg border border-ink/15 bg-canvas p-3 text-xs transition hover:border-ink hover:bg-white focus:outline-none focus:ring-2 focus:ring-accent/30"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="min-w-0 break-words font-semibold text-ink group-hover:text-accent transition">
                                  {event.title}
                                </span>
                                <span className="shrink-0 rounded border border-ink/20 bg-sand px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink">
                                  {event.fee ? `₹${event.fee}` : "Free"}
                                </span>
                              </div>

                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500">
                                {formattedDate && (
                                  <span className="inline-flex items-center gap-1">
                                    <Calendar size={11} aria-hidden="true" />
                                    <span>{formattedDate}</span>
                                  </span>
                                )}
                                {event.venue && (
                                  <span className="inline-flex min-w-0 items-center gap-1">
                                    <MapPin size={11} aria-hidden="true" />
                                    <span className="min-w-0 break-words">
                                      {event.venue}
                                    </span>
                                  </span>
                                )}
                                {hasCap && (
                                  <span>
                                    {isFull ? "Waitlist/Full" : `${remaining} left`}
                                  </span>
                                )}
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2 border-t border-ink/15 pt-4 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                  <Link
                    href={`/clubs/${encodeURIComponent(club.slug)}`}
                    className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-ink transition hover:text-accent"
                  >
                    <span>Chapter profile</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>

                  {liveOpenEvents.length > 0 ? (
                    <Link
                      href={`/register/${encodeURIComponent(club.slug)}`}
                      className="btn-brand px-4 py-2 text-xs font-bold"
                    >
                      Register Now →
                    </Link>
                  ) : (
                    <Link
                      href={`/clubs/${encodeURIComponent(club.slug)}`}
                      className="btn-secondary px-3.5 py-2 text-xs"
                    >
                      View {club.events.length} Events
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}
