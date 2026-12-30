"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal, X } from "@/lib/icons";
import type { EventItem } from "@/lib/api/types";
import {
  filterPublicEvents,
  formatFestivalCount,
  type FestivalTotals,
} from "@/lib/site-content";
import {
  EVENT_CATEGORIES,
  countActiveFilters,
  createDefaultFilters,
  filterAndSortEvents,
  getEventChapterOptions,
  hasRegistrationPopularityData,
  toDiscoveryEvent,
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
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);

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

  const totalCount =
    festivalTotals.publishedEventCount ?? discoveryEvents.length;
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

  const selectedChapterDropdownValue =
    (filters.chapters || []).length === 1 ? filters.chapters[0] : "";
  const selectedCategoryDropdownValue =
    filters.categories.length === 1 ? filters.categories[0] : "";

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  for (const ch of filters.chapters || []) {
    activeChips.push({
      key: `chap-${ch}`,
      label: ch,
      onRemove: () => toggleChapterChip(ch),
    });
  }
  for (const st of filters.statuses || []) {
    activeChips.push({
      key: `stat-${st}`,
      label: st.replace("_", " "),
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
      label: type,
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
      label: category,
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
      label: filters.fee === "free" ? "Free" : "Paid",
      onRemove: () => setFilters((prev) => ({ ...prev, fee: "all" })),
    });
  }
  if (filters.dateRange !== "upcoming") {
    activeChips.push({
      key: `date-${filters.dateRange}`,
      label: filters.dateRange === "this_week" ? "This week" : "This month",
      onRemove: () =>
        setFilters((prev) => ({ ...prev, dateRange: "upcoming" })),
    });
  }

  const effectiveSort: SortOption =
    sortBy === "most_popular" && !showPopularitySort ? "recommended" : sortBy;

  const extraFilterCount =
    filters.eventTypes.length +
    filters.formats.length +
    (filters.statuses || []).length +
    (filters.dateRange !== "upcoming" ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* Editorial Directory Intro + Filter Control Card */}
      <section
        aria-label="Filter and search events"
        className="brutal-card bg-card p-5 sm:p-7"
      >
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
            className="w-fit shrink-0 rounded-lg border border-ink/20 bg-sand px-3 py-1.5 font-mono text-xs font-bold text-ink"
          >
            {isLoading && !discoveryEvents.length
              ? "Loading events…"
              : hasActiveSearchOrFilters
                ? `${visibleCount} of ${totalCount} ${totalCount === 1 ? "event" : "events"}`
                : `${totalCount} ${totalCount === 1 ? "event" : "events"} indexed`}
          </p>
        </div>

        {/* Row 1: Full-width search */}
        <div className="mt-5 space-y-4 border-t border-ink/10 pt-4">
        <EventSearch
          value={filters.query}
          onChange={(query) => setFilters((prev) => ({ ...prev, query }))}
        />

        {/* Row 2: 3-column dropdown filters */}
        <div className="grid grid-cols-1 gap-4 border-t border-ink/10 pt-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="directory-chapter-select"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-600"
            >
              Chapter
            </label>
            <select
              id="directory-chapter-select"
              value={selectedChapterDropdownValue}
              onChange={(e) => {
                const value = e.target.value;
                setFilters((prev) => ({
                  ...prev,
                  chapters: value ? [value] : [],
                }));
              }}
              className="field-input min-h-10 font-mono text-xs font-semibold uppercase"
            >
              <option value="">
                ALL ACTIVE COMMITTEES ({discoveryEvents.length})
              </option>
              {chapterOptions.map((chapter) => (
                <option key={chapter} value={chapter}>
                  {chapter.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="directory-category-select"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-600"
            >
              Category
            </label>
            <select
              id="directory-category-select"
              value={selectedCategoryDropdownValue}
              onChange={(e) => {
                const value = e.target.value as EventCategoryOption | "";
                setFilters((prev) => ({
                  ...prev,
                  categories: value ? [value] : [],
                }));
              }}
              className="field-input min-h-10 font-mono text-xs font-semibold uppercase"
            >
              <option value="">ALL CATEGORIES</option>
              {EVENT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="directory-fee-select"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-600"
            >
              Fee Type
            </label>
            <select
              id="directory-fee-select"
              value={filters.fee}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  fee: e.target.value as FeeFilterOption,
                }))
              }
              className="field-input min-h-10 font-mono text-xs font-semibold uppercase"
            >
              <option value="all">ALL FEES (FREE &amp; PAID)</option>
              <option value="free">FREE EVENTS ONLY</option>
              <option value="paid">PAID EVENTS ONLY</option>
            </select>
          </div>
        </div>

        {/* Row 3: Quick Chapter Chips */}
        {chapterOptions.length > 0 && (
          <div
            className="flex flex-wrap gap-1.5 pt-1"
            role="group"
            aria-label="Chapter quick filters"
          >
            {chapterOptions.map((chapter) => {
              const active = (filters.chapters || []).includes(chapter);
              return (
                <button
                  key={chapter}
                  type="button"
                  onClick={() => toggleChapterChip(chapter)}
                  aria-pressed={active}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide transition focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-ink/20 bg-canvas text-ink hover:border-ink hover:bg-sand"
                  }`}
                >
                  {chapter}
                </button>
              );
            })}
          </div>
        )}

        {/* Row 4: Utility bar for active chips, advanced filters, and sorting */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 pt-3">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {activeChips.length > 0 ? (
              <>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={`Remove filter ${chip.label}`}
                    className="inline-flex items-center gap-1 rounded-md border border-ink/25 bg-sand px-2 py-0.5 font-mono text-[11px] font-semibold text-ink transition hover:border-ink hover:bg-sand/80"
                  >
                    <span>{chip.label}</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="ml-1 text-xs font-bold text-accent hover:underline"
                >
                  Reset all
                </button>
              </>
            ) : hasActiveSearchOrFilters ? (
              <button
                type="button"
                onClick={handleClearAll}
                className="text-xs font-bold text-accent hover:underline"
              >
                Clear search
              </button>
            ) : (
              <span className="font-mono text-[11px] text-zinc-500">
                Select a chapter or use filters to narrow results
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mobile Filter Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              aria-expanded={mobileFiltersOpen}
              className="btn-secondary min-h-9 px-3 py-1.5 text-xs lg:hidden"
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>More Filters</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 font-mono text-[10px] text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {/* Desktop Collapsible Advanced Filters Toggle */}
            <button
              type="button"
              onClick={() => setMoreFiltersOpen((prev) => !prev)}
              aria-expanded={moreFiltersOpen}
              aria-controls="desktop-advanced-filters"
              className={`hidden min-h-9 items-center gap-1.5 rounded-lg border-2 border-ink px-3 py-1.5 text-xs font-semibold shadow-brutal-sm transition lg:inline-flex ${
                moreFiltersOpen || extraFilterCount > 0
                  ? "bg-ink text-white"
                  : "bg-card text-ink hover:bg-sand/60"
              }`}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>{moreFiltersOpen ? "Hide Filters" : "More Filters"}</span>
              {extraFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] text-white">
                  {extraFilterCount}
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

        {/* Desktop Expandable Advanced Filters Panel */}
        {moreFiltersOpen && (
          <div
            id="desktop-advanced-filters"
            className="hidden border-t border-ink/15 pt-5 lg:block"
          >
            <EventFilters
              filters={filters}
              activeFilterCount={activeFilterCount}
              onChange={setFilters}
              onClear={handleClearFiltersOnly}
              idPrefix="desktop"
              chapterOptions={chapterOptions}
              layout="grid"
            />
          </div>
        )}
        </div>
      </section>

      {/* Full-Width 3-Column Events Grid */}
      <section aria-label="Events list" className="min-w-0">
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
