import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { backendUrl } from "@/lib/server-auth";
import { PUBLIC_CATALOG_TAG, clubCatalogTag } from "@/lib/cache-revalidation";
import { isEventPubliclyVisible } from "@/lib/event-lifecycle";
import type { EventItem, PublicClub } from "@/lib/api/types";
import {
  filterPublicEvents,
  formatFestivalCount,
  mergeChapterProfiles,
} from "@/lib/site-content";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { toDiscoveryEvent } from "@/lib/events-directory";
import { EventCard } from "@/features/events-directory/EventCard";
import { absoluteSiteUrl } from "@/lib/site-url";
import { ArrowRight, Globe, Mail, Phone, ShieldCheck } from "@/lib/icons";

export const revalidate = 60;

async function fetchClubAndEvents(clubSlug: string) {
  const normalized = clubSlug.trim().toLowerCase();
  const tags = [PUBLIC_CATALOG_TAG, clubCatalogTag(normalized)];
  try {
    const [clubRes, eventsRes] = await Promise.all([
      fetch(backendUrl(`/clubs/public/${encodeURIComponent(normalized)}`), {
        next: { revalidate: 60, tags },
      }),
      fetch(backendUrl(`/events`), {
        next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
      }),
    ]);

    const liveClub = clubRes.ok ? ((await clubRes.json()) as PublicClub) : null;
    const rawEvents = eventsRes.ok ? ((await eventsRes.json()) as EventItem[]) : [];
    const liveEvents = (Array.isArray(rawEvents) ? rawEvents : []).filter((ev) =>
      isEventPubliclyVisible(ev),
    );
    return { liveClub, liveEvents };
  } catch {
    return { liveClub: null, liveEvents: [] };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}): Promise<Metadata> {
  const { clubSlug } = await params;
  const [{ config, festivalTotals }, { liveClub }] = await Promise.all([
    getPublishedSiteConfig(),
    fetchClubAndEvents(clubSlug),
  ]);

  const chapters = mergeChapterProfiles(
    liveClub ? [liveClub] : [],
    liveClub
      ? config.chapters.filter(
          (chapter) =>
            chapter.slug.toLowerCase() === liveClub.slug.toLowerCase(),
        )
      : [],
  );
  const profile = chapters.find(
    (c) => c.slug.toLowerCase() === clubSlug.trim().toLowerCase(),
  );

  if (!profile) {
    return {
      title: `Chapter Not Found | ${config.edition.brandName} ${config.edition.year}`,
    };
  }

  return {
    title: `${profile.name} — Chapters`,
    description: `${profile.description} ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")} participate in ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")}.`,
    alternates: {
      canonical: absoluteSiteUrl(`/clubs/${encodeURIComponent(profile.slug)}`),
    },
  };
}

export default async function ClubProfilePage({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}) {
  const { clubSlug } = await params;
  const [{ config, festivalTotals }, { liveClub, liveEvents }] = await Promise.all([
    getPublishedSiteConfig(),
    fetchClubAndEvents(clubSlug),
  ]);

  const chapters = mergeChapterProfiles(
    liveClub ? [liveClub] : [],
    liveClub
      ? config.chapters.filter(
          (chapter) =>
            chapter.slug.toLowerCase() === liveClub.slug.toLowerCase(),
        )
      : [],
  );
  const normalized = clubSlug.trim().toLowerCase();
  const profile = chapters.find((c) => c.slug.toLowerCase() === normalized);

  if (!profile) {
    notFound();
  }

  const allEvents = filterPublicEvents(liveEvents);
  const hostedEvents = allEvents
    .filter((ev) => {
      const evClubSlug =
        typeof ev.club === "object" && ev.club?.slug
          ? ev.club.slug.toLowerCase()
          : "";
      const evChapters = Array.isArray(ev.chapters)
        ? ev.chapters.map((c) => c.toLowerCase())
        : [];
      return (
        evClubSlug === normalized ||
        evChapters.includes(profile.shortName.toLowerCase()) ||
        evChapters.includes(profile.name.toLowerCase())
      );
    })
    .map((ev) => toDiscoveryEvent(ev));

  const hasLiveOpenRegistration = hostedEvents.some((ev) => ev.canRegister);

  return (
    <>
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />

      <main id="main-content" className="page-shell space-y-8">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-zinc-600">
          <Link href="/" className="hover:text-ink hover:underline">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/clubs" className="hover:text-ink hover:underline">
            Chapters &amp; Clubs
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="font-semibold text-ink">
            {profile.shortName}
          </span>
        </nav>

        {/* Chapter Hero Card */}
        <section className="brutal-card bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-2xl space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill-accent">{profile.category}</span>
                <span className="pill-chip">{profile.institution}</span>
              </div>

              <div className="flex items-center gap-4">
                {profile.logoUrl ? (
                  <img
                    src={profile.logoUrl}
                    alt={`${profile.name} logo`}
                    className="h-14 w-14 rounded-xl border-2 border-ink object-contain bg-white p-1"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-sand font-display text-lg font-extrabold text-ink">
                    {profile.shortName.slice(0, 4)}
                  </div>
                )}
                <div>
                  <h1 className="page-title">{profile.name}</h1>
                  <p className="font-mono text-xs text-zinc-500">
                    Chapter Code: {profile.shortName}
                  </p>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-zinc-700 sm:text-base">
                {profile.description}
              </p>

              {profile.registrationRules && (
                <div className="flex items-start gap-2 rounded-lg border border-ink/15 bg-sand/60 p-3.5 text-xs text-zinc-700">
                  <ShieldCheck size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                  <div>
                    <strong className="block font-mono uppercase tracking-wider text-ink">
                      Chapter Participation Guidelines
                    </strong>
                    <span>{profile.registrationRules}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Organizer Contact & Actions */}
            <aside className="w-full shrink-0 space-y-3 rounded-xl border-2 border-ink bg-canvas p-5 lg:w-80">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-zinc-500">
                Organizer Desk
              </p>
              <div>
                <p className="font-display text-base font-bold text-ink">
                  {profile.contactName || `${profile.shortName} Coordinator`}
                </p>
                <p className="text-xs text-zinc-600">
                  {profile.contactRole || "Chapter Representative"}
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {profile.contactPhone && (
                  <a
                    href={`tel:${profile.contactPhone.replace(/[^+\d]/g, "")}`}
                    className="btn-secondary w-full py-2 text-xs"
                  >
                    <Phone size={13} aria-hidden="true" />
                    <span>{profile.contactPhone}</span>
                  </a>
                )}
                {profile.contactEmail && (
                  <a
                    href={`mailto:${profile.contactEmail}`}
                    className="btn-secondary w-full py-2 text-xs"
                  >
                    <Mail size={13} aria-hidden="true" />
                    <span>{profile.contactEmail}</span>
                  </a>
                )}
                {hasLiveOpenRegistration ? (
                  <Link
                    href={`/register/${encodeURIComponent(profile.slug)}`}
                    className="btn-brand w-full py-2.5 text-xs font-bold"
                  >
                    <span>Open Registration Form</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                ) : (
                  <Link href="/contact" className="btn-primary w-full py-2 text-xs">
                    Contact Chapter Desk
                  </Link>
                )}
              </div>

              {profile.socialLinks &&
                (profile.socialLinks.instagram ||
                  profile.socialLinks.linkedin ||
                  profile.socialLinks.website) && (
                  <div className="flex flex-wrap gap-2 border-t border-ink/15 pt-3">
                    {profile.socialLinks.website && (
                      <a
                        href={profile.socialLinks.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-accent hover:underline"
                      >
                        <Globe size={12} aria-hidden="true" />
                        <span>Website</span>
                      </a>
                    )}
                    {profile.socialLinks.instagram && (
                      <a
                        href={profile.socialLinks.instagram}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] font-semibold text-accent hover:underline"
                      >
                        Instagram
                      </a>
                    )}
                    {profile.socialLinks.linkedin && (
                      <a
                        href={profile.socialLinks.linkedin}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] font-semibold text-accent hover:underline"
                      >
                        LinkedIn
                      </a>
                    )}
                  </div>
                )}
            </aside>
          </div>
        </section>

        {/* Hosted Events */}
        <section aria-labelledby="hosted-events-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="hosted-events-heading"
              className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink"
            >
              Hosted Events ({hostedEvents.length})
            </h2>
            <Link
              href={`/events?chapter=${encodeURIComponent(profile.shortName)}`}
              className="font-mono text-xs font-bold text-accent hover:underline"
            >
              Filter in Events Directory →
            </Link>
          </div>

          {hostedEvents.length === 0 ? (
            <div className="brutal-card bg-card p-8 text-center">
              <p className="text-sm font-bold text-ink">
                No events listed for this chapter yet.
              </p>
              <Link href="/events" className="btn-secondary mt-4 text-xs">
                Browse All Events
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {hostedEvents.map((ev) => (
                <EventCard key={ev.slug} event={ev} />
              ))}
            </div>
          )}
        </section>
      </main>

      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
