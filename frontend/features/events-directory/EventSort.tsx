"use client";

import { ArrowUpDown } from "@/lib/icons";
import type { SortOption } from "@/lib/events-directory";

interface EventSortProps {
  value: SortOption;
  onChange: (nextSort: SortOption) => void;
  showPopularitySort: boolean;
  id?: string;
}

export function EventSort({
  value,
  onChange,
  showPopularitySort,
  id = "event-directory-sort",
}: EventSortProps) {
  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor={id}
        className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-zinc-500"
      >
        <ArrowUpDown size={13} className="text-zinc-400" aria-hidden="true" />
        <span className="hidden sm:inline">Sort by</span>
      </label>
      <select
        id={id}
        aria-label="Sort events"
        value={value}
        onChange={(e) => onChange(e.target.value as SortOption)}
        className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 shadow-subtle outline-none transition hover:border-zinc-300 focus:border-brand-600 focus:ring-2 focus:ring-brand-500/15"
      >
        <option value="recommended">Recommended</option>
        <option value="soonest">Soonest</option>
        <option value="price_asc">Price: low to high</option>
        <option value="newest">Newest / Priority</option>
        {showPopularitySort && (
          <option value="most_popular">Most popular</option>
        )}
      </select>
    </div>
  );
}
