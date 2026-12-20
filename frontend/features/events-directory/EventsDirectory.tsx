"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal, X } from "@/lib/icons";
import type { EventItem } from "@/lib/api/types";
import { formatFestivalCount, type FestivalTotals } from "@/lib/site-content";
import { filterPublicEvents } from "@/lib/site-content";
import {
  countActiveFilters,
  createDefaultFilters,
  filterAndSortEvents,
  getEventChapterOptions,
  hasRegistrationPopularityData,
  toDiscoveryEvent,
  type DateFilterOption,
  type EventCategoryOption,
  type EventDirectoryFilters,
  type EventFormatOption,
  type EventStatusFilterOption,
  type EventTypeOption,
  type FeeFilterOption,
  type SortOption,
} from "@/lib/events-directory";
import { EventSearch } from "./EventSearch";
import { EventSort } from "./EventSort";
import { EventFilters } from "./EventFilters";
import { EventList } from "./EventList";
import { EmptyEventsState } from "./EmptyEventsState";
import { LoadingEventsState } from "./LoadingEventsState";
import { EventErrorState } from "./EventErrorState";
import { MobileFilterSheet } from "./MobileFilterSheet";

interface EventsDirectoryProps {
  initialEvents: EventItem[];
  initialError?: boolean;
  initialQuery?: Record<string, string | undefined>;
  editionYear?: number;
  festivalTotals: FestivalTotals;
}

const FEE_QUICK_OPTIONS: Array<{ value: FeeFilterOption; label: string }> = [
  { value: "all", label: "All fees" },
  { value: "free", label: "Free" },
  { value: "paid", label: "Paid" },
];

const DATE_QUICK_OPTIONS: Array<{ value: DateFilterOption; label: string }> = [
  { value: "upcoming", label: "Upcoming" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
];

function parseInitialFilters(
  initialQuery?: Record<string, string | undefined>,
): EventDirectoryFilters {
  const defaults = createDefaultFilters();
  if (!initialQuery) return defaults;

  const splitParam = (val?: string) =>
    val
      ? val
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  return {
    query: initialQuery.q || "",
    eventTypes: splitParam(initialQuery.type) as EventTypeOption[],
    categories: splitParam(initialQuery.category) as EventCategoryOption[],
    formats: splitParam(initialQuery.format) as EventFormatOption[],
    chapters: splitParam(initialQuery.chapter),
    statuses: splitParam(initialQuery.status) as EventStatusFilterOption[],
    fee:
      initialQuery.fee === "free" || initialQuery.fee === "paid"
        ? initialQuery.fee
        : "all",
    dateRange:
      initialQuery.date === "this_week" || initialQuery.date === "this_month"
        ? initialQuery.date
        : "upcoming",
  };
}

export function EventsDirectory({
  initialEvents,
  initialError = false,
  initialQuery,
  editionYear = 2027,
  festivalTotals,
}: EventsDirectoryProps) {
  const [filters, setFilters] = useState<EventDirectoryFilters>(() =>
    parseInitialFilters(initialQuery),
  );
  const [sortBy, setSortBy] = useState<SortOption>(
    (initialQuery?.sort as SortOption) || "recommended",
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Sync URL query params for shareable filtered views without causing full page reloads
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.eventTypes.length > 0) params.set("type", filters.eventTypes.join(","));
    if (filters.categories.length > 0) params.set("category", filters.categories.join(","));
    if (filters.formats.length > 0) params.set("format", filters.formats.join(","));
    if ((filters.chapters || []).length > 0) {
      params.set("chapter", filters.chapters.join(","));
    }
    if ((filters.statuses || []).length > 0) {
      params.set("status", filters.statuses.join(","));
    }
    if (filters.fee !== "all") params.set("fee", filters.fee);
    if (filters.dateRange !== "upcoming") params.set("date", filters.dateRange);
    if (sortBy !== "recommended") params.set("sort", sortBy);

    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [filters, sortBy]);

  const {
    data: rawEvents = initialEvents,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<EventItem[]>({
    queryKey: ["events-directory"],
    queryFn: async () => {
      const res = await fetch("/api/events", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "Failed to load events");
      }
      const data = await res.json();
      if (!Array.isArray(data)) {
        throw new Error("Invalid events payload");
      }
      return filterPublicEvents(data);
    },
    initialData: initialError ? undefined : initialEvents,
    initialDataUpdatedAt: initialError ? undefined : 0,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const discoveryEvents = useMemo(
    () => rawEvents.map((ev) => toDiscoveryEvent(ev)),
    [rawEvents],
  );
  const chapterOptions = useMemo(
    () => getEventChapterOptions(discoveryEvents),
    [discoveryEvents],
  );

  const showPopularitySort = useMemo(
    () => hasRegistrationPopularityData(rawEvents),
    [rawEvents],
  );

  const activeFilterCount = useMemo(
    () => countActiveFilters(filters),
    [filters],
  );

  const hasActiveSearchOrFilters = Boolean(
    filters.query.trim() || activeFilterCount > 0,
  );

  const filteredEvents = useMemo(
    () => filterAndSortEvents(discoveryEvents, filters, sortBy),
    [discoveryEvents, filters, sortBy],
  );

  const totalCount = festivalTotals.publishedEventCount;
  const visibleCount = filteredEvents.length;

  function handleClearFiltersOnly() {
    setFilters((prev) => ({
      ...createDefaultFilters(),
      query: prev.query,
    }));
  }

  function handleClearAll() {
    setFilters(createDefaultFilters());
    setSortBy("recommended");
  }

  function toggleChapterChip(chapter: string) {
    setFilters((prev) => {
      const existing = prev.chapters || [];
      const next = existing.includes(chapter)
        ? existing.filter((c) => c !== chapter)
        : [...existing, chapter];
      return { ...prev, chapters: next };
    });
  }

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  for (const ch of filters.chapters || []) {
    activeChips.push({
      key: `chap-${ch}`,
      label: `Chapter: ${ch}`,
      onRemove: () => toggleChapterChip(ch),
    });
  }
  for (const st of filters.statuses || []) {
    activeChips.push({
      key: `stat-${st}`,
      label: `Status: ${st.replace("_", " ")}`,
      onRemove: () =>
        setFilters((prev) => ({
          ...prev,
          statuses: prev.statuses.filter((s) => s !== st),
        })),
    });
  }
  for (const type of filters.eventTypes) {
    activeChips.push({
      key: `type-${type}`,
      label: `Type: ${type}`,
      onRemove: () =>
        setFilters((prev) => ({
          ...prev,
          eventTypes: prev.eventTypes.filter((t) => t !== type),
        })),
    });
  }
  for (const category of filters.categories) {
    activeChips.push({
      key: `cat-${category}`,
      label: `Category: ${category}`,
      onRemove: () =>
        setFilters((prev) => ({
          ...prev,
          categories: prev.categories.filter((c) => c !== category),
        })),
    });
  }
  for (const format of filters.formats) {
    activeChips.push({
      key: `fmt-${format}`,
      label: format,
      onRemove: () =>
        setFilters((prev) => ({
          ...prev,
          formats: prev.formats.filter((f) => f !== format),
        })),
    });
  }
  if (filters.fee !== "all") {
    activeChips.push({
      key: `fee-${filters.fee}`,
      label: filters.fee === "free" ? "Free events" : "Paid events",
      onRemove: () => setFilters((prev) => ({ ...prev, fee: "all" })),
    });
  }
  if (filters.dateRange !== "upcoming") {
    activeChips.push({
      key: `date-${filters.dateRange}`,
      label:
        filters.dateRange === "this_week" ? "This week" : "This month",
      onRemove: () =>
        setFilters((prev) => ({ ...prev, dateRange: "upcoming" })),
    });
  }

  const effectiveSort: SortOption =
    sortBy === "most_popular" && !showPopularitySort ? "recommended" : sortBy;

  return (
    <div className="space-y-6">
      {/* Editorial Directory Intro */}
      <section className="brutal-card bg-card p-5 sm:p-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <span className="pill-accent">
              Zephyr {editionYear} ·{" "}
              {formatFestivalCount(
                festivalTotals.publishedChapterCount,
                "chapter",
                "Chapter count unavailable",
              )}
            </span>
            <h1 className="page-title mt-2">Events Directory</h1>
            <p className="page-subtitle">
              Discover competitions, hackathons, robotics arenas, esports, workshops, and campus showcases across all Zephyr chapters.
            </p>
          </div>
          <p
            aria-live="polite"
            aria-label={formatFestivalCount(
              totalCount,
              "event",
              "Event count unavailable",
            )}
            className="shrink-0 rounded-lg border border-ink/20 bg-sand px-3 py-1.5 font-mono text-xs font-bold text-ink"
          >
            {isLoading && !discoveryEvents.length
              ? "Loading events…"
              : totalCount === null
                ? "Event count unavailable"
                : `${totalCount} ${totalCount === 1 ? "event" : "events"} indexed`}
          </p>
        </div>

        {/* Chapter Quick-Filter Chips */}
        <div className="mt-5 border-t border-ink/10 pt-4">
          <p className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Browse by Chapter &amp; Committee
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chapter quick filters">
            <button
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, chapters: [] }))}
              aria-pressed={(filters.chapters || []).length === 0}
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                (filters.chapters || []).length === 0
                  ? "border-ink bg-ink text-white"
                  : "border-ink/20 bg-canvas text-ink hover:border-ink"
              }`}
            >
              All Chapters
            </button>
            {chapterOptions.map((chapter) => {
              const active = (filters.chapters || []).includes(chapter);
              return (
                <button
                  key={chapter}
                  type="button"
                  onClick={() => toggleChapterChip(chapter)}
                  aria-pressed={active}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                    active
                      ? "border-ink bg-accent text-white"
                      : "border-ink/20 bg-canvas text-ink hover:border-ink hover:bg-sand"
                  }`}
                >
                  {chapter}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search + Sort + Mobile/Tablet Filter Trigger */}
        <div className="mt-4 flex flex-col gap-3 border-t border-ink/10 pt-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <EventSearch
              value={filters.query}
              onChange={(query) => setFilters((prev) => ({ ...prev, query }))}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              aria-expanded={mobileFiltersOpen}
              className="btn-secondary px-3.5 py-2 text-xs lg:hidden"
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 font-mono text-[10px] font-semibold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <EventSort
              value={effectiveSort}
              onChange={setSortBy}
              showPopularitySort={showPopularitySort}
            />
          </div>
        </div>

        {/* Tablet Horizontal Quick-Filter Toolbar */}
        <div className="mt-3 hidden flex-wrap items-center gap-2 border-t border-ink/10 pt-3 md:flex lg:hidden">
          <div className="flex items-center gap-1" role="group" aria-label="Filter by fee">
            {FEE_QUICK_OPTIONS.map((opt) => {
              const active = filters.fee === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilters((prev) => ({ ...prev, fee: opt.value }))}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-ink/20 bg-white text-zinc-700 hover:bg-sand/60"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="h-4 w-px bg-ink/15" aria-hidden="true" />

          <div className="flex items-center gap-1" role="group" aria-label="Filter by date">
            {DATE_QUICK_OPTIONS.map((opt) => {
              const active = filters.dateRange === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, dateRange: opt.value }))
                  }
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-ink/20 bg-white text-zinc-700 hover:bg-sand/60"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Result Count & Active Filter Chips */}
        {hasActiveSearchOrFilters && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                aria-live="polite"
                className="mr-1 font-mono text-xs font-bold text-ink"
              >
                Showing {visibleCount} of{" "}
                {totalCount === null
                  ? "Event count unavailable"
                  : `${totalCount} ${totalCount === 1 ? "event" : "events"}`}
              </span>

              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remove filter ${chip.label}`}
                  className="inline-flex items-center gap-1 rounded-md border border-ink/25 bg-sand px-2 py-0.5 font-mono text-[11px] font-semibold text-ink transition hover:border-ink hover:bg-sand/80 focus:outline-none focus:ring-2 focus:ring-accent/30"
                >
                  <span>{chip.label}</span>
                  <X size={11} aria-hidden="true" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleClearAll}
              className="text-xs font-bold text-accent transition hover:underline focus:outline-none focus:ring-2 focus:ring-accent/30"
            >
              Clear filters
            </button>
          </div>
        )}
      </section>

      {/* Main Content: Left Filter Sidebar (Desktop) + Event List (Right) */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <aside
          aria-label="Event filters"
          className="brutal-card hidden w-64 shrink-0 bg-card p-5 lg:sticky lg:top-20 lg:block"
        >
          <EventFilters
            filters={filters}
            activeFilterCount={activeFilterCount}
            onChange={setFilters}
            onClear={handleClearFiltersOnly}
            idPrefix="desktop"
            chapterOptions={chapterOptions}
          />
        </aside>

        <section aria-label="Events list" className="min-w-0 flex-1">
          {isLoading && discoveryEvents.length === 0 ? (
            <LoadingEventsState />
          ) : isError && discoveryEvents.length === 0 ? (
            <EventErrorState
              message={error instanceof Error ? error.message : undefined}
              onRetry={() => refetch()}
            />
          ) : visibleCount === 0 ? (
            <EmptyEventsState
              hasActiveSearchOrFilters={hasActiveSearchOrFilters}
              searchQuery={filters.query}
              onClearAll={handleClearAll}
            />
          ) : (
            <EventList events={filteredEvents} />
          )}
        </section>
      </div>

      <MobileFilterSheet
        isOpen={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        filters={filters}
        activeFilterCount={activeFilterCount}
        resultCount={visibleCount}
        onChange={setFilters}
        onClear={handleClearFiltersOnly}
        chapterOptions={chapterOptions}
      />
    </div>
  );
}
