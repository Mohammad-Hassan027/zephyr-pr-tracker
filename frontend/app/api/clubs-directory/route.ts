import { NextResponse } from "next/server";
import { backendUrl } from "@/lib/server-auth";
import { isEventPubliclyVisible } from "@/lib/event-lifecycle";
import { clubCatalogTag, PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";

export const revalidate = 60;

type ClubSummary = {
  _id?: string;
  name: string;
  slug: string;
};

type BackendEvent = {
  _id?: string;
  name: string;
  slug: string;
  date?: string | null;
  venue?: string;
  fee?: number;
  description?: string;
  status?: string;
  capacity?: number | null;
  approvedCount?: number;
  waitlistedCount?: number;
  waitlistEnabled?: boolean;
};

export type ClubDirectoryEntry = {
  id: string;
  name: string;
  slug: string;
  events: Array<{
    id: string;
    name: string;
    title: string;
    slug: string;
    date: string | null;
    venue?: string;
    fee?: number;
    description?: string;
    status?: string;
    capacity?: number | null;
    approvedCount?: number;
    waitlistedCount?: number;
    waitlistEnabled?: boolean;
  }>;
};

export async function GET() {
  try {
    const clubsRes = await fetch(backendUrl("/clubs"), {
      next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
    });
    if (!clubsRes.ok) {
      return NextResponse.json(
        { error: "Failed to load clubs" },
        { status: 502 },
      );
    }

    const clubs = (await clubsRes.json()) as ClubSummary[];
    if (!Array.isArray(clubs)) {
      return NextResponse.json(
        { error: "Invalid clubs response" },
        { status: 502 },
      );
    }

    // Filter out known placeholder club slug 't' defensively
    const validClubs = clubs.filter((c) => c && c.slug && c.slug.toLowerCase() !== "t");

    const directory: ClubDirectoryEntry[] = await Promise.all(
      validClubs.map(async (club) => {
        const eventsRes = await fetch(
          backendUrl(`/events?club=${encodeURIComponent(club.slug)}`),
          {
            next: {
              revalidate: 60,
              tags: [PUBLIC_CATALOG_TAG, clubCatalogTag(club.slug)],
            },
          },
        );
        const rawEvents = eventsRes.ok
          ? ((await eventsRes.json()) as BackendEvent[])
          : [];

        const openEvents = (Array.isArray(rawEvents) ? rawEvents : []).filter((event) =>
          isEventPubliclyVisible(event),
        );

        return {
          id: String(club._id || club.slug),
          name: club.name,
          slug: club.slug,
          events: openEvents.map((event) => ({
            id: String(event._id || event.slug),
            name: event.name,
            title: event.name,
            slug: event.slug,
            date: event.date ?? null,
            venue: event.venue || "",
            fee: event.fee ?? 0,
            description: event.description || "",
            status: event.status || "open",
            capacity: event.capacity ?? null,
            approvedCount: event.approvedCount ?? 0,
            waitlistedCount: event.waitlistedCount ?? 0,
            waitlistEnabled: event.waitlistEnabled !== false,
          })),
        };
      }),
    );

    return NextResponse.json(directory);
  } catch (_err) {
    return NextResponse.json(
      { error: "Failed to load clubs directory" },
      { status: 502 },
    );
  }
}
