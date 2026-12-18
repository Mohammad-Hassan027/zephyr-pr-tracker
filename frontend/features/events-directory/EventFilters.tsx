"use client";

import {
  EVENT_CATEGORIES,
  EVENT_FORMATS,
  EVENT_TYPES,
  type DateFilterOption,
  type EventCategoryOption,
  type EventDirectoryFilters,
  type EventFormatOption,
  type EventTypeOption,
  type FeeFilterOption,
} from "@/lib/events-directory";

interface EventFiltersProps {
  filters: EventDirectoryFilters;
  activeFilterCount: number;
  onChange: (nextFilters: EventDirectoryFilters) => void;
  onClear: () => void;
  idPrefix?: string;
}

const FEE_OPTIONS: Array<{ value: FeeFilterOption; label: string }> = [
  { value: "all", label: "All" },
  { value: "free", label: "Free" },
  { value: "paid", label: "Paid" },
];

const DATE_OPTIONS: Array<{ value: DateFilterOption; label: string }> = [
  { value: "upcoming", label: "Upcoming" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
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

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-3">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-700">
          Filters
          {activeFilterCount > 0 && (
            <span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
              {activeFilterCount}
            </span>
          )}
        </h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="rounded text-xs font-medium text-brand-600 transition hover:text-brand-700 hover:underline focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          >
            Clear all
          </button>
        )}
      </div>

      {/* 1. Event Type */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-zinc-900">
          Event type
        </legend>
        <div className="space-y-1.5 pt-1">
          {EVENT_TYPES.map((type) => {
            const checked = filters.eventTypes.includes(type);
            const inputId = `${idPrefix}-type-${type.toLowerCase()}`;
            return (
              <label
                key={type}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-zinc-50"
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => handleTypeToggle(type)}
                  className="h-4 w-4 rounded border-zinc-300 text-brand-600 focus:ring-2 focus:ring-brand-500/25"
                />
                <span className={checked ? "font-semibold text-zinc-900" : ""}>
                  {type}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* 2. Category */}
      <fieldset className="space-y-2 border-t border-zinc-100 pt-4">
        <legend className="text-xs font-semibold text-zinc-900">
          Category
        </legend>
        <div className="space-y-1.5 pt-1">
          {EVENT_CATEGORIES.map((category) => {
            const checked = filters.categories.includes(category);
            const inputId = `${idPrefix}-category-${category.toLowerCase()}`;
            return (
              <label
                key={category}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-zinc-50"
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => handleCategoryToggle(category)}
                  className="h-4 w-4 rounded border-zinc-300 text-brand-600 focus:ring-2 focus:ring-brand-500/25"
                />
                <span className={checked ? "font-semibold text-zinc-900" : ""}>
                  {category}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* 3. Format */}
      <fieldset className="space-y-2 border-t border-zinc-100 pt-4">
        <legend className="text-xs font-semibold text-zinc-900">Format</legend>
        <div className="grid grid-cols-2 gap-2 pt-1">
          {EVENT_FORMATS.map((format) => {
            const active = filters.formats.includes(format);
            return (
              <button
                key={format}
                type="button"
                aria-pressed={active}
                onClick={() => handleFormatToggle(format)}
                className={`min-h-9 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                  active
                    ? "border-zinc-900 bg-zinc-900 text-white shadow-subtle"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                {format}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* 4. Fee */}
      <fieldset className="space-y-2 border-t border-zinc-100 pt-4">
        <legend className="text-xs font-semibold text-zinc-900">Fee</legend>
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {FEE_OPTIONS.map((option) => {
            const active = filters.fee === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...filters, fee: option.value })}
                className={`min-h-9 rounded-lg border px-2 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                  active
                    ? "border-zinc-900 bg-zinc-900 text-white shadow-subtle"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* 5. Date */}
      <fieldset className="space-y-2 border-t border-zinc-100 pt-4">
        <legend className="text-xs font-semibold text-zinc-900">Date</legend>
        <div className="space-y-1.5 pt-1">
          {DATE_OPTIONS.map((option) => {
            const checked = filters.dateRange === option.value;
            const inputId = `${idPrefix}-date-${option.value}`;
            return (
              <label
                key={option.value}
                htmlFor={inputId}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-zinc-700 transition hover:bg-zinc-50"
              >
                <input
                  id={inputId}
                  type="radio"
                  name={`${idPrefix}-date-filter`}
                  checked={checked}
                  onChange={() =>
                    onChange({ ...filters, dateRange: option.value })
                  }
                  className="h-4 w-4 border-zinc-300 text-brand-600 focus:ring-2 focus:ring-brand-500/25"
                />
                <span className={checked ? "font-semibold text-zinc-900" : ""}>
                  {option.label}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
