import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { backendUrl } from "@/lib/server-auth";
import { isEventPubliclyVisible } from "@/lib/event-lifecycle";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import type { EventItem, PublicClub } from "@/lib/api/types";
import {
  filterPublicEvents,
  mergeChapterProfiles,
  formatFestivalCount,
} from "@/lib/site-content";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { absoluteSiteUrl } from "@/lib/site-url";
import ClubsSearch, { type MergedClubEntry } from "./ClubsSearch";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  return {
    title: `Chapters & Clubs — ${config.edition.brandName} ${config.edition.year}`,
    description: `Explore student chapters, professional bodies, and committees participating in Zephyr ${config.edition.year} at TCET Mumbai. ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")} and ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")}.`,
    alternates: { canonical: absoluteSiteUrl("/clubs") },
  };
}

async function getClubsAndEvents() {
  try {
    const [clubsRes, eventsRes] = await Promise.all([
      fetch(backendUrl("/clubs"), {
        next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
      }),
      fetch(backendUrl("/events"), {
        next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
      }),
    ]);

    const clubsPayload = clubsRes.ok ? await clubsRes.json() : [];
    const eventsPayload = eventsRes.ok ? await eventsRes.json() : [];
    const liveClubs = Array.isArray(clubsPayload) ? (clubsPayload as PublicClub[]) : [];
    const liveEvents = Array.isArray(eventsPayload) ? (eventsPayload as EventItem[]) : [];

    return {
      liveClubs,
      liveEvents: (Array.isArray(liveEvents) ? liveEvents : []).filter((ev) =>
        isEventPubliclyVisible(ev),
      ),
    };
  } catch (error) {
    console.error("Failed to load public clubs directory:", error);
    return { liveClubs: [], liveEvents: [] };
  }
}

export default async function ClubsPage() {
  const [{ config, festivalTotals }, { liveClubs, liveEvents }] = await Promise.all([
    getPublishedSiteConfig(),
    getClubsAndEvents(),
  ]);

  const liveClubSlugs = new Set(liveClubs.map((club) => club.slug.toLowerCase()));
  const publishedCmsProfiles = config.chapters.filter((chapter) =>
    liveClubSlugs.has(chapter.slug.toLowerCase()),
  );
  const chapters = mergeChapterProfiles(liveClubs, publishedCmsProfiles);
  const allEvents = filterPublicEvents(liveEvents);

  const mergedDirectory: MergedClubEntry[] = chapters.map((chapter) => {
    const slugLower = chapter.slug.toLowerCase();
    const shortLower = chapter.shortName.toLowerCase();
    const chapterEvents = allEvents.filter((ev) => {
      const evClubSlug =
        typeof ev.club === "object" && ev.club?.slug
          ? ev.club.slug.toLowerCase()
          : "";
      const evChapters = Array.isArray(ev.chapters)
        ? ev.chapters.map((c) => c.toLowerCase())
        : [];
      return (
        evClubSlug === slugLower ||
        evChapters.includes(shortLower) ||
        evChapters.includes(chapter.name.toLowerCase())
      );
    });

    return {
      ...chapter,
      hasLiveClubAccount: liveClubSlugs.has(slugLower),
      events: chapterEvents.map((ev) => ({
        title: ev.name || "",
        slug: ev.slug,
        date: ev.date ?? null,
        venue: ev.venue || "",
        fee: ev.fee ?? 0,
        description: ev.description || "",
        status: ev.status || "open",
        capacity: ev.capacity ?? null,
        approvedCount: ev.approvedCount ?? 0,
        waitlistedCount: ev.waitlistedCount ?? 0,
        waitlistEnabled: ev.waitlistEnabled !== false,
      })),
    };
  });

  return (
    <>
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />
      <main id="main-content" className="page-shell space-y-6">
        <ClubsSearch
          initialClubs={mergedDirectory}
          totalEvents={festivalTotals.publishedEventCount}
          totalChapters={festivalTotals.publishedChapterCount}
          editionYear={config.edition.year}
        />
      </main>
      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
