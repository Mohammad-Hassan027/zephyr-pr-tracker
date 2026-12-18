import type { Metadata } from "next";
import Header from "@/components/Header";
import { backendUrl } from "@/lib/server-auth";
import type { EventItem } from "@/lib/api/types";
import { isEventPubliclyVisible } from "@/lib/event-lifecycle";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import { EventsDirectory } from "@/features/events-directory/EventsDirectory";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Events Directory | Zephyr PR Tracker",
  description:
    "Discover competitions, workshops, fests, and campus experiences across active Zephyr clubs.",
};

async function fetchPublicEvents(): Promise<{
  events: EventItem[];
  error: boolean;
}> {
  try {
    const res = await fetch(backendUrl("/events"), {
      next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
    });
    if (!res.ok) {
      return { events: [], error: true };
    }
    const raw = (await res.json()) as EventItem[];
    if (!Array.isArray(raw)) {
      return { events: [], error: true };
    }

    const visible = raw.filter((ev) => {
      if (!ev || !ev.slug) return false;
      const clubSlug =
        typeof ev.club === "object" && ev.club?.slug
          ? String(ev.club.slug).trim().toLowerCase()
          : "";
      if (clubSlug === "t") return false;
      return isEventPubliclyVisible(ev);
    });

    return { events: visible, error: false };
  } catch (err) {
    console.error("Failed to load public events directory:", err);
    return { events: [], error: true };
  }
}

export default async function EventsPage() {
  const { events, error } = await fetchPublicEvents();

  return (
    <>
      <Header />
      <main className="page-shell">
        <EventsDirectory initialEvents={events} initialError={error} />
      </main>
    </>
  );
}
