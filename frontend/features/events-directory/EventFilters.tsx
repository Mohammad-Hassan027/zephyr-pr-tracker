"use client";

import {
  EVENT_CATEGORIES,
  EVENT_FORMATS,
  EVENT_TYPES,
  type DateFilterOption,
  type EventCategoryOption,
  type EventDirectoryFilters,
  type EventFormatOption,
  type EventStatusFilterOption,
  type EventTypeOption,
  type FeeFilterOption,
} from "@/lib/events-directory";

interface EventFiltersProps {
  filters: EventDirectoryFilters;
  activeFilterCount: number;
  onChange: (nextFilters: EventDirectoryFilters) => void;
  onClear: () => void;
  idPrefix?: string;
  chapterOptions: string[];
  layout?: "stacked" | "grid";
}

const FEE_OPTIONS: Array<{ value: FeeFilterOption; label: string }> = [
  { value: "all", label: "All" },
  { value: "free", label: "Free" },
  { value: "paid", label: "Paid" },
];

const DATE_OPTIONS: Array<{ value: DateFilterOption; label: string }> = [
  { value: "upcoming", label: "All Upcoming" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
];

const STATUS_OPTIONS: Array<{ value: EventStatusFilterOption; label: string }> = [
  { value: "open", label: "Open" },
  { value: "opening_soon", label: "Opening soon" },
  { value: "full", label: "Full / Waitlist" },
];

function toggleArrayItem<T>(list: T[], item: T): T[] {
  return list.includes(item)
    ? list.filter((existing) => existing !== item)
    : [...list, item];
}

export function EventFilters({
  filters,
  activeFilterCount,
  onChange,
  onClear,
  idPrefix = "sidebar",
  chapterOptions,
  layout = "stacked",
}: EventFiltersProps) {
  function handleTypeToggle(type: EventTypeOption) {
    onChange({
      ...filters,
      eventTypes: toggleArrayItem(filters.eventTypes, type),
    });
  }

  function handleCategoryToggle(category: EventCategoryOption) {
    onChange({
      ...filters,
      categories: toggleArrayItem(filters.categories, category),
    });
  }

  function handleFormatToggle(format: EventFormatOption) {
    onChange({
      ...filters,
      formats: toggleArrayItem(filters.formats, format),
    });
  }

  function handleChapterToggle(chapter: string) {
    onChange({
      ...filters,
      chapters: toggleArrayItem(filters.chapters || [], chapter),
    });
  }

  function handleStatusToggle(status: EventStatusFilterOption) {
    onChange({
      ...filters,
      statuses: toggleArrayItem(filters.statuses || [], status),
    });
  }

  const isGrid = layout === "grid";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-3">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
          {isGrid ? "Additional Filters" : "Filters"}
          {activeFilterCount > 0 && (
            <span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-ink px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
              {activeFilterCount}
            </span>
          )}
        </h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="rounded text-xs font-bold text-accent transition hover:underline focus:outline-none focus:ring-2 focus:ring-accent/30"
          >
            Clear all
          </button>
        )}
      </div>

      <div
        className={
          isGrid
            ? "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4"
            : "space-y-5"
        }
      >
      {/* Registration Status */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-ink">
          Registration status
        </legend>
        <div className="space-y-1.5 pt-1">
          {STATUS_OPTIONS.map((opt) => {
            const checked = (filters.statuses || []).includes(opt.value);
            const inputId = `${idPrefix}-status-${opt.value}`;
            return (
              <label
                key={opt.value}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-sand/60"
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => handleStatusToggle(opt.value)}
                  className="h-4 w-4 rounded border-zinc-400 text-accent focus:ring-2 focus:ring-accent/30"
                />
                <span className={checked ? "font-semibold text-ink" : ""}>
                  {opt.label}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Chapter / Committee (shown in stacked/mobile mode; desktop has top dropdown + chips) */}
      {!isGrid && (
      <fieldset className="space-y-2 border-t border-ink/10 pt-4">
        <legend className="text-xs font-bold text-ink">
          Chapter / Committee
        </legend>
        <div className="max-h-48 space-y-1 overflow-y-auto pr-1 pt-1">
          {chapterOptions.map((chapter) => {
            const checked = (filters.chapters || []).includes(chapter);
            const inputId = `${idPrefix}-chapter-${chapter.toLowerCase().replace(/\s+/g, "-")}`;
            return (
              <label
                key={chapter}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-sand/60"
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => handleChapterToggle(chapter)}
                  className="h-4 w-4 rounded border-zinc-400 text-accent focus:ring-2 focus:ring-accent/30"
                />
                <span className={checked ? "font-semibold text-ink" : ""}>
                  {chapter}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      )}

      {/* Event Type */}
      <fieldset className={isGrid ? "space-y-2" : "space-y-2 border-t border-ink/10 pt-4"}>
        <legend className="text-xs font-bold text-ink">Event type</legend>
        <div className="space-y-1.5 pt-1">
          {EVENT_TYPES.map((type) => {
            const checked = filters.eventTypes.includes(type);
            const inputId = `${idPrefix}-type-${type.toLowerCase()}`;
            return (
              <label
                key={type}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-sand/60"
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => handleTypeToggle(type)}
                  className="h-4 w-4 rounded border-zinc-400 text-accent focus:ring-2 focus:ring-accent/30"
                />
                <span className={checked ? "font-semibold text-ink" : ""}>
                  {type}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Category (shown in stacked/mobile mode; desktop has top dropdown) */}
      {!isGrid && (
      <fieldset className="space-y-2 border-t border-ink/10 pt-4">
        <legend className="text-xs font-bold text-ink">Category</legend>
        <div className="space-y-1.5 pt-1">
          {EVENT_CATEGORIES.map((category) => {
            const checked = filters.categories.includes(category);
            const inputId = `${idPrefix}-category-${category.toLowerCase()}`;
            return (
              <label
                key={category}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-sand/60"
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => handleCategoryToggle(category)}
                  className="h-4 w-4 rounded border-zinc-400 text-accent focus:ring-2 focus:ring-accent/30"
                />
                <span className={checked ? "font-semibold text-ink" : ""}>
                  {category}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      )}

      {/* Format */}
      <fieldset className={isGrid ? "space-y-2" : "space-y-2 border-t border-ink/10 pt-4"}>
        <legend className="text-xs font-bold text-ink">Format</legend>
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {EVENT_FORMATS.map((format) => {
            const active = filters.formats.includes(format);
            return (
              <button
                key={format}
                type="button"
                aria-pressed={active}
                onClick={() => handleFormatToggle(format)}
                className={`min-h-9 rounded-lg border px-2 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                  active
                    ? "border-ink bg-ink text-white shadow-subtle"
                    : "border-ink/20 bg-white text-zinc-700 hover:border-ink hover:bg-sand/60"
                }`}
              >
                {format}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Fee (shown in stacked/mobile mode; desktop has top dropdown) */}
      {!isGrid && (
      <fieldset className="space-y-2 border-t border-ink/10 pt-4">
        <legend className="text-xs font-bold text-ink">Fee</legend>
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {FEE_OPTIONS.map((option) => {
            const active = filters.fee === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...filters, fee: option.value })}
                className={`min-h-9 rounded-lg border px-2 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                  active
                    ? "border-ink bg-ink text-white shadow-subtle"
                    : "border-ink/20 bg-white text-zinc-700 hover:border-ink hover:bg-sand/60"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      )}

      {/* Date */}
      <fieldset className={isGrid ? "space-y-2" : "space-y-2 border-t border-ink/10 pt-4"}>
        <legend className="text-xs font-bold text-ink">Date</legend>
        <div className="space-y-1.5 pt-1">
          {DATE_OPTIONS.map((option) => {
            const checked = filters.dateRange === option.value;
            const inputId = `${idPrefix}-date-${option.value}`;
            return (
              <label
                key={option.value}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-sand/60"
              >
                <input
                  id={inputId}
                  type="radio"
                  name={`${idPrefix}-date-filter`}
                  checked={checked}
                  onChange={() =>
                    onChange({ ...filters, dateRange: option.value })
                  }
                  className="h-4 w-4 border-zinc-400 text-accent focus:ring-2 focus:ring-accent/30"
                />
                <span className={checked ? "font-semibold text-ink" : ""}>
                  {option.label}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      </div>
    </div>
  );
}
