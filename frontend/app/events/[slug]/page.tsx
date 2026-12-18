import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import { backendUrl } from "@/lib/server-auth";
import type { EventItem } from "@/lib/api/types";
import { clubCatalogTag, PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import { getEventDetailState } from "@/lib/event-detail-state";
import EventDetailView from "./EventDetailView";

export const revalidate = 60;

type FetchEventResult =
  | { kind: "ok"; event: EventItem }
  | { kind: "not_found" }
  | { kind: "unavailable" };

async function fetchPublicEvent(
  slug: string,
  clubSlug?: string,
): Promise<FetchEventResult> {
  const normalizedSlug = String(slug || "").trim();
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
    if (!event || !event.slug) {
      return { kind: "not_found" };
    }

    return { kind: "ok", event };
  } catch (err) {
    console.error("Failed to fetch public event detail:", err);
    return { kind: "unavailable" };
  }
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ club?: string }>;
}): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const result = await fetchPublicEvent(slug, query.club);

  if (result.kind !== "ok") {
    return {
      title: "Event Not Found | Zephyr PR Tracker",
      description:
        "This event could not be found or is no longer accepting registrations.",
    };
  }

  const detail = getEventDetailState({
    event: result.event,
    clubSlugFallback: query.club,
  });

  const title = detail.clubName
    ? `${detail.name} — ${detail.clubName} | Zephyr PR Tracker`
    : `${detail.name} | Zephyr PR Tracker`;

  const description =
    detail.descriptionText.length > 160
      ? `${detail.descriptionText.slice(0, 157)}...`
      : detail.descriptionText;

  return {
    title,
    description,
  };
}

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ club?: string; ref?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const result = await fetchPublicEvent(slug, query.club);

  if (result.kind === "not_found") {
    notFound();
  }

  if (result.kind === "unavailable") {
    const retryHref = query.club
      ? `/events/${encodeURIComponent(slug)}?club=${encodeURIComponent(query.club)}`
      : `/events/${encodeURIComponent(slug)}`;

    return (
      <>
        <Header />
        <main className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center p-4 sm:p-6">
          <div className="surface-card w-full p-8 text-center space-y-3">
            <span className="pill-chip">Service Unavailable</span>
            <h1 className="text-lg font-bold text-zinc-900">
              Event Details Temporarily Unavailable
            </h1>
            <p className="text-xs text-zinc-500">
              Could not load event details for{" "}
              <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-zinc-800">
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
      </>
    );
  }

  return (
    <>
      <Header />
      <EventDetailView
        initialEvent={result.event}
        clubSlugQuery={query.club || ""}
        referralCode={query.ref || ""}
      />
    </>
  );
}
