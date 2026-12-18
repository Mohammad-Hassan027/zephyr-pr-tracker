"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal, X } from "@/lib/icons";
import type { EventItem } from "@/lib/api/types";
import {
  countActiveFilters,
  createDefaultFilters,
  filterAndSortEvents,
  hasRegistrationPopularityData,
  toDiscoveryEvent,
  type DateFilterOption,
  type EventDirectoryFilters,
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

export function EventsDirectory({
  initialEvents,
  initialError = false,
}: EventsDirectoryProps) {
  const [filters, setFilters] = useState<EventDirectoryFilters>(
    createDefaultFilters,
  );
  const [sortBy, setSortBy] = useState<SortOption>("recommended");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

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
      return data.filter((ev) => {
        const clubSlug =
          typeof ev?.club === "object" && ev.club?.slug
            ? String(ev.club.slug).trim().toLowerCase()
            : "";
        return clubSlug !== "t";
      });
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

  const totalCount = discoveryEvents.length;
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

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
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
      {/* Compact Page Intro */}
      <section className="surface-card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="page-title">Events Directory</h1>
            <p className="page-subtitle">
              Discover competitions, workshops, fests, and campus experiences.
            </p>
          </div>
          <p
            aria-live="polite"
            className="shrink-0 font-mono text-xs font-medium text-zinc-600"
          >
            {isLoading && !discoveryEvents.length
              ? "Loading events…"
              : `${totalCount} ${totalCount === 1 ? "event" : "events"} available`}
          </p>
        </div>

        {/* Search + Sort + Mobile/Tablet Filter Trigger */}
        <div className="mt-5 flex flex-col gap-3 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center">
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
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-zinc-900 px-1.5 font-mono text-[10px] font-semibold text-white">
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
        <div className="mt-3 hidden flex-wrap items-center gap-2 border-t border-zinc-100 pt-3 md:flex lg:hidden">
          <div className="flex items-center gap-1" role="group" aria-label="Filter by fee">
            {FEE_QUICK_OPTIONS.map((opt) => {
              const active = filters.fee === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilters((prev) => ({ ...prev, fee: opt.value }))}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                    active
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="h-4 w-px bg-zinc-200" aria-hidden="true" />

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
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                    active
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                aria-live="polite"
                className="font-mono text-xs font-medium text-zinc-600 mr-1"
              >
                Showing {visibleCount} of {totalCount}{" "}
                {totalCount === 1 ? "event" : "events"}
              </span>

              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remove filter ${chip.label}`}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-100/80 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-200/70 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  <span>{chip.label}</span>
                  <X size={11} aria-hidden="true" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleClearAll}
              className="text-xs font-medium text-brand-600 transition hover:text-brand-700 hover:underline focus:outline-none focus:ring-2 focus:ring-brand-500/20"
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
          className="surface-card hidden w-64 shrink-0 p-5 lg:sticky lg:top-20 lg:block"
        >
          <EventFilters
            filters={filters}
            activeFilterCount={activeFilterCount}
            onChange={setFilters}
            onClear={handleClearFiltersOnly}
            idPrefix="desktop"
          />
        </aside>

        <section
          aria-label="Events list"
          className="min-w-0 flex-1"
        >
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
      />
    </div>
  );
}
