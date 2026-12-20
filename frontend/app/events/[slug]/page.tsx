import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { backendUrl } from "@/lib/server-auth";
import type { EventItem } from "@/lib/api/types";
import { clubCatalogTag, PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import { getEventDetailState } from "@/lib/event-detail-state";
import { filterPublicEvents, formatFestivalCount } from "@/lib/site-content";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { absoluteSiteUrl } from "@/lib/site-url";
import EventDetailView from "./EventDetailView";

export const revalidate = 60;

type FetchEventResult =
  | { kind: "ok"; event: EventItem; isLive: boolean }
  | { kind: "not_found" }
  | { kind: "unavailable" };

async function fetchPublicEvent(
  slug: string,
  clubSlug?: string,
): Promise<FetchEventResult> {
  const normalizedSlug = String(slug || "").trim().toLowerCase();
  if (!normalizedSlug) {
    return { kind: "not_found" };
  }

  const normalizedClub = clubSlug ? clubSlug.trim().toLowerCase() : "";
  const tags = normalizedClub
    ? [PUBLIC_CATALOG_TAG, clubCatalogTag(normalizedClub)]
    : [PUBLIC_CATALOG_TAG];

  const query = normalizedClub
    ? `?club=${encodeURIComponent(normalizedClub)}`
    : "";

  try {
    const res = await fetch(
      backendUrl(`/events/${encodeURIComponent(normalizedSlug)}${query}`),
      {
        next: { revalidate: 60, tags },
      },
    );

    if (res.status === 404) {
      return { kind: "not_found" };
    }

    if (!res.ok) {
      return { kind: "unavailable" };
    }

    const event = (await res.json()) as EventItem;
    if (event && event.slug) {
      return { kind: "ok", event, isLive: true };
    }
    return { kind: "not_found" };
  } catch (err) {
    console.error("Backend lookup failed for event detail:", err);
    return { kind: "unavailable" };
  }
}

async function fetchAllPublicEvents(): Promise<EventItem[]> {
  try {
    const res = await fetch(backendUrl("/events"), {
      next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
    });
    const raw = res.ok ? ((await res.json()) as EventItem[]) : [];
    return filterPublicEvents(Array.isArray(raw) ? raw : []);
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ club?: string }>;
}): Promise<Metadata> {
  const [{ slug }, query, { config, festivalTotals }] = await Promise.all([
    params,
    searchParams,
    getPublishedSiteConfig(),
  ]);
  const result = await fetchPublicEvent(slug, query.club);

  if (result.kind !== "ok") {
    return {
      title: `Event Not Found | ${config.edition.brandName} ${config.edition.year}`,
      description:
        "This event could not be found or is no longer accepting registrations.",
    };
  }

  const detail = getEventDetailState({
    event: result.event,
    clubSlugFallback: query.club,
  });

  const title = detail.clubName
    ? `${detail.name} — ${detail.clubName}`
    : `${detail.name}`;

  const description =
    detail.descriptionText.length > 160
      ? `${detail.descriptionText.slice(0, 157)}...`
      : detail.descriptionText;
  const festivalDescription = `${description} Zephyr ${config.edition.year} includes ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")} across ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")}.`;

  const canonical = absoluteSiteUrl(`/events/${encodeURIComponent(slug)}`);

  return {
    title,
    description: festivalDescription,
    alternates: { canonical },
    openGraph: {
      title: `${title} | ${config.edition.brandName} ${config.edition.year}`,
      description: festivalDescription,
      url: canonical,
    },
  };
}

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ club?: string; ref?: string }>;
}) {
  const [{ slug }, query, { config, festivalTotals }] = await Promise.all([
    params,
    searchParams,
    getPublishedSiteConfig(),
  ]);
  const [result, allEvents] = await Promise.all([
    fetchPublicEvent(slug, query.club),
    fetchAllPublicEvents(),
  ]);

  if (result.kind === "not_found") {
    notFound();
  }

  if (result.kind === "unavailable") {
    const retryHref = query.club
      ? `/events/${encodeURIComponent(slug)}?club=${encodeURIComponent(query.club)}`
      : `/events/${encodeURIComponent(slug)}`;

    return (
      <>
        <Header
          editionYear={config.edition.year}
          logoAssetUrl={config.hero.logoAssetUrl}
          logoAlt={config.hero.logoAlt}
          festivalTotals={festivalTotals}
        />
        <main id="main-content" className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center p-4 sm:p-6">
          <div className="brutal-card w-full p-8 text-center space-y-3">
            <span className="pill-chip">Service Unavailable</span>
            <h1 className="text-lg font-bold text-ink">
              Event Details Temporarily Unavailable
            </h1>
            <p className="text-xs text-zinc-600">
              Could not load event details for{" "}
              <code className="rounded bg-sand px-1 py-0.5 font-mono text-ink">
                {slug}
              </code>
              . Please check your connection or try again shortly.
            </p>
            <div className="flex flex-col justify-center gap-2 pt-3 sm:flex-row">
              <Link href={retryHref} className="btn-primary px-4 py-2 text-xs">
                Retry
              </Link>
              <Link href="/events" className="btn-secondary px-4 py-2 text-xs">
                Browse All Events
              </Link>
            </div>
          </div>
        </main>
        <Footer config={config} festivalTotals={festivalTotals} />
      </>
    );
  }

  const eventClubSlug =
    typeof result.event.club === "object" && result.event.club?.slug
      ? result.event.club.slug.toLowerCase()
      : (query.club || "").toLowerCase();

  const relatedEvents = allEvents
    .filter((ev) => {
      if (!ev || ev.slug === result.event.slug) return false;
      const evClubSlug =
        typeof ev.club === "object" && ev.club?.slug
          ? ev.club.slug.toLowerCase()
          : "";
      return (
        (eventClubSlug && evClubSlug === eventClubSlug) ||
        (result.event.category && ev.category === result.event.category)
      );
    })
    .slice(0, 3);

  const eventJsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: result.event.name,
    description: result.event.description,
    startDate: result.event.date || undefined,
    eventAttendanceMode:
      result.event.format === "Online"
        ? "https://schema.org/OnlineEventAttendanceMode"
        : result.event.format === "Hybrid"
          ? "https://schema.org/MixedEventAttendanceMode"
          : "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: result.event.venue || config.venue.name,
      address: config.venue.addressLine,
    },
    organizer: {
      "@type": "Organization",
      name:
        typeof result.event.club === "object" && result.event.club?.name
          ? result.event.club.name
          : config.institution.tsdwTitle,
    },
    offers: {
      "@type": "Offer",
      price: result.event.fee ?? 0,
      priceCurrency: "INR",
      url: absoluteSiteUrl(`/events/${encodeURIComponent(result.event.slug)}`),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
      />
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />
      <EventDetailView
        initialEvent={result.event}
        clubSlugQuery={query.club || ""}
        referralCode={query.ref || ""}
        relatedEvents={relatedEvents}
      />
      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
