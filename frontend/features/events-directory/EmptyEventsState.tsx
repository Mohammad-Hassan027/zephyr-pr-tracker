import Link from "next/link";
import { Search } from "@/lib/icons";

interface EmptyEventsStateProps {
  hasActiveSearchOrFilters: boolean;
  searchQuery: string;
  onClearAll: () => void;
}

export function EmptyEventsState({
  hasActiveSearchOrFilters,
  searchQuery,
  onClearAll,
}: EmptyEventsStateProps) {
  return (
    <div className="brutal-card bg-card p-8 text-center sm:p-12">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-ink/20 bg-sand text-ink">
        <Search size={18} aria-hidden="true" />
      </div>

      <h2 className="mt-4 text-base font-bold text-ink">
        {hasActiveSearchOrFilters
          ? "No matching events found"
          : "No upcoming events available right now"}
      </h2>

      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-600 sm:text-sm">
        {hasActiveSearchOrFilters
          ? searchQuery.trim()
            ? `No events matched "${searchQuery.trim()}" with your selected filters. Try adjusting or clearing your filters.`
            : "No events matched your selected filter criteria. Try clearing one or more filters."
          : "Approved campus clubs have not published upcoming events yet. Check back soon or explore the clubs directory."}
      </p>

      <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
        {hasActiveSearchOrFilters ? (
          <button
            type="button"
            onClick={onClearAll}
            className="btn-primary px-4 py-2 text-xs"
          >
            Clear all filters
          </button>
        ) : (
          <>
            <Link href="/clubs" className="btn-primary px-4 py-2 text-xs">
              Browse Clubs Directory
            </Link>
            <Link href="/my-registrations" className="btn-secondary px-4 py-2 text-xs">
              Check My Registrations
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
