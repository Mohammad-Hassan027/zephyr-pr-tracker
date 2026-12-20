"use client";

import { useEffect } from "react";
import { X } from "@/lib/icons";
import type { EventDirectoryFilters } from "@/lib/events-directory";
import { EventFilters } from "./EventFilters";

interface MobileFilterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  filters: EventDirectoryFilters;
  activeFilterCount: number;
  resultCount: number;
  onChange: (nextFilters: EventDirectoryFilters) => void;
  onClear: () => void;
  chapterOptions: string[];
}

export function MobileFilterSheet({
  isOpen,
  onClose,
  filters,
  activeFilterCount,
  resultCount,
  onChange,
  onClear,
  chapterOptions,
}: MobileFilterSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/50 backdrop-blur-sm sm:items-center sm:p-4 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Filter events"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-zinc-200 bg-white shadow-elevated sm:max-w-md sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Filter Events
            </h2>
            <p className="font-mono text-[11px] text-zinc-500">
              {resultCount} {resultCount === 1 ? "event" : "events"} matching
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          <EventFilters
            filters={filters}
            activeFilterCount={activeFilterCount}
            onChange={onChange}
            onClear={onClear}
            idPrefix="mobile"
            chapterOptions={chapterOptions}
          />
        </div>

        <div className="flex items-center gap-2 border-t border-zinc-100 bg-zinc-50/80 px-4 py-3">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="btn-secondary flex-1 py-2.5 text-xs"
            >
              Clear Filters
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="btn-primary flex-1 py-2.5 text-xs"
          >
            Show {resultCount} {resultCount === 1 ? "Event" : "Events"}
          </button>
        </div>
      </div>
    </div>
  );
}
