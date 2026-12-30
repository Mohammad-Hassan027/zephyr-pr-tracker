"use client";

import { Search, X } from "@/lib/icons";

interface EventSearchProps {
  value: string;
  onChange: (nextValue: string) => void;
  id?: string;
}

export function EventSearch({
  value,
  onChange,
  id = "event-directory-search",
}: EventSearchProps) {
  return (
    <div className="relative w-full">
      <label htmlFor={id} className="sr-only">
        Search events, chapters, or keywords
      </label>
      <Search
        size={15}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
        aria-hidden="true"
      />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search events, chapters, or keywords..."
        className="field-input pl-9 pr-9 text-sm sm:text-xs"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search query"
          className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 focus:outline-none focus:ring-2 focus:ring-accent/30"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
