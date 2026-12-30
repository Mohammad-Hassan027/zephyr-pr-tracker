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
        className="min-h-9 rounded-lg border border-zinc-900/20 bg-white px-3 py-1.5 text-xs font-medium text-ink shadow-subtle outline-none transition hover:border-ink focus:border-ink focus:ring-2 focus:ring-accent/20"
      >
        <option value="recommended">Recommended</option>
        <option value="soonest">Soonest</option>
        <option value="price_asc">Price: Low to High</option>
        <option value="newest">Newest / Priority</option>
        {showPopularitySort && (
          <option value="most_popular">Most Popular</option>
        )}
      </select>
    </div>
  );
}
