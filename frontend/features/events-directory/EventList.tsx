"use client";

import { useEffect, useState } from "react";
import type { DiscoveryEvent } from "@/lib/events-directory";
import { EventCard } from "./EventCard";

interface EventListProps {
  events: DiscoveryEvent[];
  pageSize?: number;
}

export function EventList({ events, pageSize = 24 }: EventListProps) {
  const [visibleCount, setVisibleCount] = useState(pageSize);

  useEffect(() => {
    setVisibleCount(pageSize);
  }, [events.length, pageSize]);

  const visibleEvents = events.slice(0, visibleCount);
  const remaining = Math.max(0, events.length - visibleEvents.length);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {visibleEvents.map((event) => (
          <EventCard key={event.id || event.slug} event={event} />
        ))}
      </div>

      {remaining > 0 && (
        <div className="brutal-card flex flex-col items-center justify-between gap-3 bg-card p-4 sm:flex-row">
          <p className="font-mono text-xs text-zinc-600">
            Showing {visibleEvents.length} of {events.length} events
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + pageSize)}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Load {Math.min(pageSize, remaining)} more
            </button>
            <button
              type="button"
              onClick={() => setVisibleCount(events.length)}
              className="btn-primary px-4 py-2 text-xs"
            >
              Show all ({events.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
