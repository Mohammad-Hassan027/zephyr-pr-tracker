import type { MetadataRoute } from "next";
import { backendUrl } from "@/lib/server-auth";
import { absoluteSiteUrl } from "@/lib/site-url";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import {
  DEFAULT_ZEPHYR_2027_CONFIG,
  ZEPHYR_2027_MIGRATION_EVENTS,
} from "@/lib/site-content";

export const revalidate = 60;

const STATIC_PUBLIC_ROUTES = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/about", changeFrequency: "weekly", priority: 0.9 },
  { path: "/events", changeFrequency: "hourly", priority: 1 },
  { path: "/clubs", changeFrequency: "hourly", priority: 0.9 },
  { path: "/contact", changeFrequency: "weekly", priority: 0.8 },
  { path: "/sponsors", changeFrequency: "weekly", priority: 0.8 },
  { path: "/register", changeFrequency: "hourly", priority: 0.8 },
  { path: "/my-registrations", changeFrequency: "weekly", priority: 0.6 },
  { path: "/signup", changeFrequency: "monthly", priority: 0.4 },
] as const;

type ClubSummary = {
  slug?: unknown;
};

type PublicEventSummary = {
  slug?: unknown;
};

function validClubSlug(club: ClubSummary) {
  if (typeof club.slug !== "string") {
    return null;
  }

  const slug = club.slug.trim();
  if (!slug || slug.toLowerCase() === "t") {
    return null;
  }

  return slug;
}

async function getPublicClubSlugs() {
  const unique = new Set<string>(
    DEFAULT_ZEPHYR_2027_CONFIG.chapters.map((c) => c.slug),
  );
  try {
    const res = await fetch(backendUrl("/clubs"), {
      next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
    });

    if (res.ok) {
      const clubs = (await res.json()) as ClubSummary[];
      if (Array.isArray(clubs)) {
        clubs
          .map(validClubSlug)
          .filter((slug): slug is string => Boolean(slug))
          .forEach((slug) => unique.add(slug));
      }
    }
  } catch {
    // Fallback to default chapters
  }
  return Array.from(unique);
}

async function getPublicEventSlugs() {
  const unique = new Set<string>(
    ZEPHYR_2027_MIGRATION_EVENTS.map((ev) => ev.slug),
  );
  try {
    const res = await fetch(backendUrl("/events"), {
      next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
    });

    if (res.ok) {
      const events = (await res.json()) as PublicEventSummary[];
      if (Array.isArray(events)) {
        for (const ev of events) {
          if (typeof ev?.slug === "string" && ev.slug.trim()) {
            unique.add(ev.slug.trim());
          }
        }
      }
    }
  } catch {
    // Fallback to default catalog
  }
  return Array.from(unique);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const generatedAt = new Date();
  const staticUrls: MetadataRoute.Sitemap = STATIC_PUBLIC_ROUTES.map((route) => ({
    url: absoluteSiteUrl(route.path),
    lastModified: generatedAt,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const [clubSlugs, eventSlugs] = await Promise.all([
    getPublicClubSlugs(),
    getPublicEventSlugs(),
  ]);

  const clubProfileUrls: MetadataRoute.Sitemap = clubSlugs.map((slug) => ({
    url: absoluteSiteUrl(`/clubs/${encodeURIComponent(slug)}`),
    lastModified: generatedAt,
    changeFrequency: "daily",
    priority: 0.75,
  }));

  const clubRegisterUrls: MetadataRoute.Sitemap = clubSlugs.map((slug) => ({
    url: absoluteSiteUrl(`/register/${encodeURIComponent(slug)}`),
    lastModified: generatedAt,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const eventUrls: MetadataRoute.Sitemap = eventSlugs.map((slug) => ({
    url: absoluteSiteUrl(`/events/${encodeURIComponent(slug)}`),
    lastModified: generatedAt,
    changeFrequency: "daily",
    priority: 0.8,
  }));

  return [
    ...staticUrls,
    ...clubProfileUrls,
    ...clubRegisterUrls,
    ...eventUrls,
  ];
}
