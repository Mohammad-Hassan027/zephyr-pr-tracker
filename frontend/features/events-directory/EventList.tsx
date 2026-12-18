import type { DiscoveryEvent } from "@/lib/events-directory";
import { EventCard } from "./EventCard";

interface EventListProps {
  events: DiscoveryEvent[];
}

export function EventList({ events }: EventListProps) {
  return (
    <div className="space-y-4">
      {events.map((event) => (
        <EventCard key={event.id || event.slug} event={event} />
      ))}
    </div>
  );
}
