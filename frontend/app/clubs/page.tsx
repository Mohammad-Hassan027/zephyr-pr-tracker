import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { backendUrl } from "@/lib/server-auth";
import { isEventPubliclyVisible } from "@/lib/event-lifecycle";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import type { EventItem, PublicClub } from "@/lib/api/types";
import {
  mergeChapterProfiles,
  mergePublicEventsCatalog,
} from "@/lib/site-content";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { absoluteSiteUrl } from "@/lib/site-url";
import ClubsSearch, { type MergedClubEntry } from "./ClubsSearch";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { config } = await getPublishedSiteConfig();
  return {
    title: `Chapters & Clubs — ${config.edition.brandName} ${config.edition.year}`,
    description:
      "Explore all 16 student chapters, professional bodies, and committees participating in Zephyr 2027 at TCET Mumbai.",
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

    const liveClubs = clubsRes.ok ? ((await clubsRes.json()) as PublicClub[]) : [];
    const liveEvents = eventsRes.ok ? ((await eventsRes.json()) as EventItem[]) : [];

    return {
      liveClubs: Array.isArray(liveClubs) ? liveClubs : [],
      liveEvents: (Array.isArray(liveEvents) ? liveEvents : []).filter((ev) =>
        isEventPubliclyVisible(ev),
      ),
    };
  } catch {
    return { liveClubs: [], liveEvents: [] };
  }
}

export default async function ClubsPage() {
  const [{ config }, { liveClubs, liveEvents }] = await Promise.all([
    getPublishedSiteConfig(),
    getClubsAndEvents(),
  ]);

  const chapters = mergeChapterProfiles(liveClubs, config.chapters);
  const allEvents = mergePublicEventsCatalog(liveEvents);
  const liveClubSlugs = new Set(liveClubs.map((c) => c.slug.toLowerCase()));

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

  const totalEvents = allEvents.length;

  return (
    <>
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
      />
      <main id="main-content" className="page-shell space-y-6">
        <ClubsSearch
          initialClubs={mergedDirectory}
          totalEvents={totalEvents}
          editionYear={config.edition.year}
        />
      </main>
      <Footer config={config} />
    </>
  );
}
