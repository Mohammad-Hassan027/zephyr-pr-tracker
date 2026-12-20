import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { backendUrl } from "@/lib/server-auth";
import type { EventItem } from "@/lib/api/types";
import { isEventPubliclyVisible } from "@/lib/event-lifecycle";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import { EventsDirectory } from "@/features/events-directory/EventsDirectory";
import { filterPublicEvents } from "@/lib/site-content";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { formatFestivalCount } from "@/lib/site-content";
import { absoluteSiteUrl } from "@/lib/site-url";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  return {
    title: `Events Directory — ${config.edition.brandName} ${config.edition.year}`,
    description: `Discover competitions, hackathons, robotics battles, esports, workshops, and creative challenges across ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")}. ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")} are currently listed.`,
    alternates: { canonical: absoluteSiteUrl("/events") },
  };
}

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

    const visibleLive = raw.filter((ev) => ev && ev.slug && isEventPubliclyVisible(ev));
    return { events: filterPublicEvents(visibleLive), error: false };
  } catch (err) {
    console.error("Failed to load public events directory:", err);
    return { events: [], error: true };
  }
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ events, error }, { config, festivalTotals }, resolvedSearchParams] = await Promise.all([
    fetchPublicEvents(),
    getPublishedSiteConfig(),
    searchParams,
  ]);

  const flatQuery: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(resolvedSearchParams || {})) {
    flatQuery[k] = Array.isArray(v) ? v[0] : v;
  }

  return (
    <>
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />
      <main id="main-content" className="page-shell">
        <EventsDirectory
          initialEvents={events}
          initialError={error}
          initialQuery={flatQuery}
          editionYear={config.edition.year}
          festivalTotals={festivalTotals}
        />
      </main>
      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
