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
import {
  filterClubHostedEvents,
  getClubMonogram,
  hasAnySocialLink,
  normalizeSafeExternalUrl,
} from "@/lib/club-profile";
import { absoluteSiteUrl } from "@/lib/site-url";
import { ClubEventsSection } from "@/features/club-profile/ClubEventsSection";
import { ClubProfileShareButton } from "@/features/club-profile/ClubProfileShareButton";
import {
  ArrowRight,
  Building2,
  ExternalLink,
  Globe,
  Mail,
  Phone,
  ShieldCheck,
} from "@/lib/icons";

export const revalidate = 60;

type FetchClubResult =
  | { kind: "ok"; liveClub: PublicClub; liveEvents: EventItem[]; otherClubs: PublicClub[] }
  | { kind: "not_found" }
  | { kind: "unavailable" };

async function fetchClubData(clubSlug: string): Promise<FetchClubResult> {
  const normalized = clubSlug.trim().toLowerCase();
  if (!normalized) {
    return { kind: "not_found" };
  }
  const tags = [PUBLIC_CATALOG_TAG, clubCatalogTag(normalized)];
  try {
    const [clubRes, eventsRes, allClubsRes] = await Promise.all([
      fetch(backendUrl(`/clubs/public/${encodeURIComponent(normalized)}`), {
        next: { revalidate: 60, tags },
      }),
      fetch(backendUrl("/events"), {
        next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
      }),
      fetch(backendUrl("/clubs"), {
        next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
      }),
    ]);

    if (clubRes.status === 404) {
      return { kind: "not_found" };
    }
    if (!clubRes.ok) {
      return { kind: "unavailable" };
    }

    const liveClub = (await clubRes.json()) as PublicClub;
    if (!liveClub || !liveClub.slug) {
      return { kind: "not_found" };
    }

    const rawEvents = eventsRes.ok ? ((await eventsRes.json()) as EventItem[]) : [];
    const liveEvents = (Array.isArray(rawEvents) ? rawEvents : []).filter((ev) =>
      isEventPubliclyVisible(ev),
    );
    const rawClubs = allClubsRes.ok ? ((await allClubsRes.json()) as PublicClub[]) : [];
    const otherClubs = (Array.isArray(rawClubs) ? rawClubs : []).filter(
      (club) => club?.slug && club.slug.toLowerCase() !== normalized,
    );

    return { kind: "ok", liveClub, liveEvents, otherClubs };
  } catch (err) {
    console.error("Failed to fetch public club profile:", err);
    return { kind: "unavailable" };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}): Promise<Metadata> {
  const { clubSlug } = await params;
  const [{ config, festivalTotals }, result] = await Promise.all([
    getPublishedSiteConfig(),
    fetchClubData(clubSlug),
  ]);

  if (result.kind !== "ok") {
    return {
      title: `Chapter Not Found | ${config.edition.brandName} ${config.edition.year}`,
    };
  }

  const chapters = mergeChapterProfiles(
    [result.liveClub],
    config.chapters.filter(
      (chapter) =>
        chapter.slug.toLowerCase() === result.liveClub.slug.toLowerCase(),
    ),
  );
  const profile = chapters[0];

  if (!profile) {
    return {
      title: `Chapter Not Found | ${config.edition.brandName} ${config.edition.year}`,
    };
  }

  const canonical = absoluteSiteUrl(`/clubs/${encodeURIComponent(profile.slug)}`);
  const safeLogoUrl = normalizeSafeExternalUrl(profile.logoUrl);
  const description = `${profile.description} ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")} participate in ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")}.`;

  return {
    title: `${profile.name} — Chapters`,
    description,
    alternates: { canonical },
    openGraph: {
      title: `${profile.name} | ${config.edition.brandName} ${config.edition.year}`,
      description,
      url: canonical,
      ...(safeLogoUrl ? { images: [{ url: safeLogoUrl, alt: `${profile.name} logo` }] } : {}),
    },
  };
}

export default async function ClubProfilePage({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}) {
  const { clubSlug } = await params;
  const [{ config, festivalTotals }, result] = await Promise.all([
    getPublishedSiteConfig(),
    fetchClubData(clubSlug),
  ]);

  if (result.kind === "not_found") {
    notFound();
  }

  if (result.kind === "unavailable") {
    return (
      <>
        <Header
          editionYear={config.edition.year}
          logoAssetUrl={config.hero.logoAssetUrl}
          logoAlt={config.hero.logoAlt}
          festivalTotals={festivalTotals}
        />
        <main
          id="main-content"
          className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center p-4 sm:p-6"
        >
          <div className="brutal-card w-full space-y-3 bg-card p-8 text-center">
            <span className="pill-chip">Service Unavailable</span>
            <h1 className="text-lg font-bold text-ink">
              Chapter Profile Temporarily Unavailable
            </h1>
            <p className="text-xs text-zinc-600">
              Could not load chapter details for{" "}
              <code className="rounded bg-sand px-1 py-0.5 font-mono text-ink">
                {clubSlug}
              </code>
              . Please check your connection or try again shortly.
            </p>
            <div className="flex flex-col justify-center gap-2 pt-3 sm:flex-row">
              <Link
                href={`/clubs/${encodeURIComponent(clubSlug)}`}
                className="btn-primary px-4 py-2 text-xs"
              >
                Retry
              </Link>
              <Link href="/clubs" className="btn-secondary px-4 py-2 text-xs">
                Browse Chapters
              </Link>
            </div>
          </div>
        </main>
        <Footer config={config} festivalTotals={festivalTotals} />
      </>
    );
  }

  const normalized = clubSlug.trim().toLowerCase();
  const chapters = mergeChapterProfiles(
    [result.liveClub],
    config.chapters.filter(
      (chapter) =>
        chapter.slug.toLowerCase() === result.liveClub.slug.toLowerCase(),
    ),
  );
  const profile = chapters.find((c) => c.slug.toLowerCase() === normalized);

  if (!profile) {
    notFound();
  }

  const allEvents = filterPublicEvents(result.liveEvents);
  const hostedEvents = filterClubHostedEvents(allEvents, profile).map((ev) =>
    toDiscoveryEvent(ev),
  );

  const openEventsCount = hostedEvents.filter(
    (ev) => ev.registrationStatus === "open",
  ).length;
  const freeEventsCount = hostedEvents.filter((ev) => ev.isFree).length;
  const waitlistOrSoonCount = hostedEvents.filter(
    (ev) =>
      ev.registrationStatus === "opening_soon" ||
      ev.registrationStatus === "full",
  ).length;
  const hasLiveOpenRegistration = hostedEvents.some((ev) => ev.canRegister);

  const safeLogoUrl = normalizeSafeExternalUrl(profile.logoUrl);
  const safeWebsiteUrl = normalizeSafeExternalUrl(profile.socialLinks?.website);
  const safeInstagramUrl = normalizeSafeExternalUrl(profile.socialLinks?.instagram);
  const safeLinkedinUrl = normalizeSafeExternalUrl(profile.socialLinks?.linkedin);
  const showSocialLinks = hasAnySocialLink({
    website: safeWebsiteUrl,
    instagram: safeInstagramUrl,
    linkedin: safeLinkedinUrl,
  });

  const relatedChapters = mergeChapterProfiles(
    result.otherClubs,
    config.chapters.filter((ch) =>
      result.otherClubs.some(
        (other) => other.slug.toLowerCase() === ch.slug.toLowerCase(),
      ),
    ),
  ).slice(0, 4);

  const sameAs = [safeWebsiteUrl, safeInstagramUrl, safeLinkedinUrl].filter(Boolean);
  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: profile.name,
    alternateName: profile.shortName || undefined,
    description: profile.description || undefined,
    url: absoluteSiteUrl(`/clubs/${encodeURIComponent(profile.slug)}`),
    logo: safeLogoUrl || undefined,
    email: profile.contactEmail || undefined,
    telephone: profile.contactPhone || undefined,
    parentOrganization: {
      "@type": "CollegeOrUniversity",
      name: profile.institution || config.institution.name,
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
      />
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />

      <main id="main-content" className="page-shell space-y-8">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 text-xs text-zinc-600"
        >
          <Link href="/" className="hover:text-ink hover:underline">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/clubs" className="hover:text-ink hover:underline">
            Chapters &amp; Clubs
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="font-semibold text-ink">
            {profile.shortName || profile.name}
          </span>
        </nav>

        {/* Chapter Hero Card */}
        <section className="brutal-card bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill-accent">{profile.category}</span>
                {profile.institution && (
                  <span className="pill-chip inline-flex items-center gap-1">
                    <Building2 size={11} aria-hidden="true" />
                    <span>{profile.institution}</span>
                  </span>
                )}
              </div>

              <div className="flex items-start gap-4">
                {safeLogoUrl ? (
                  <img
                    src={safeLogoUrl}
                    alt={`${profile.name} logo`}
                    className="h-16 w-16 shrink-0 rounded-xl border-2 border-ink bg-white object-contain p-1.5"
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-sand font-display text-lg font-extrabold text-ink">
                    {getClubMonogram(profile.shortName, profile.name)}
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <h1 className="page-title">{profile.name}</h1>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-500">
                    <span>Code: {profile.shortName || profile.slug.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>/clubs/{profile.slug}</span>
                  </div>
                </div>
              </div>

              <p className="max-w-2xl whitespace-pre-line text-sm leading-relaxed text-zinc-700 sm:text-base">
                {profile.description}
              </p>

              {/* Quick Stats Strip */}
              <dl className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-4">
                <div className="rounded-lg border border-ink/15 bg-canvas p-3">
                  <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Hosted Events
                  </dt>
                  <dd className="mt-0.5 font-display text-2xl font-extrabold text-ink">
                    {hostedEvents.length}
                  </dd>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                  <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                    Open Now
                  </dt>
                  <dd className="mt-0.5 font-display text-2xl font-extrabold text-emerald-900">
                    {openEventsCount}
                  </dd>
                </div>
                <div className="rounded-lg border border-ink/15 bg-canvas p-3">
                  <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Free Events
                  </dt>
                  <dd className="mt-0.5 font-display text-2xl font-extrabold text-ink">
                    {freeEventsCount}
                  </dd>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                  <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    Soon / Full
                  </dt>
                  <dd className="mt-0.5 font-display text-2xl font-extrabold text-amber-900">
                    {waitlistOrSoonCount}
                  </dd>
                </div>
              </dl>

              {profile.registrationRules && (
                <div className="flex items-start gap-2.5 rounded-lg border border-ink/15 bg-sand/60 p-3.5 text-xs text-zinc-700">
                  <ShieldCheck
                    size={15}
                    className="mt-0.5 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <strong className="block font-mono uppercase tracking-wider text-ink">
                      Chapter Participation Guidelines
                    </strong>
                    <p className="whitespace-pre-line leading-relaxed">
                      {profile.registrationRules}
                    </p>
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
                    <span className="truncate">{profile.contactEmail}</span>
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
                <ClubProfileShareButton
                  clubName={profile.name}
                  clubSlug={profile.slug}
                />
              </div>

              {showSocialLinks && (
                <div className="space-y-2 border-t border-ink/15 pt-3">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Connect Online
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {safeWebsiteUrl && (
                      <a
                        href={safeWebsiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-ink/20 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-ink transition hover:border-ink hover:text-accent"
                      >
                        <Globe size={12} aria-hidden="true" />
                        <span>Website</span>
                        <ExternalLink size={10} aria-hidden="true" />
                      </a>
                    )}
                    {safeInstagramUrl && (
                      <a
                        href={safeInstagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-ink/20 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-ink transition hover:border-ink hover:text-accent"
                      >
                        <span>Instagram</span>
                        <ExternalLink size={10} aria-hidden="true" />
                      </a>
                    )}
                    {safeLinkedinUrl && (
                      <a
                        href={safeLinkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-ink/20 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-ink transition hover:border-ink hover:text-accent"
                      >
                        <span>LinkedIn</span>
                        <ExternalLink size={10} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </aside>
          </div>
        </section>

        {/* Hosted Events with Filter & Search */}
        <ClubEventsSection
          events={hostedEvents}
          chapterShortName={profile.shortName || profile.name}
        />

        {/* Explore Other Chapters */}
        {relatedChapters.length > 0 && (
          <section
            aria-labelledby="other-chapters-heading"
            className="space-y-4 border-t border-ink/10 pt-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="other-chapters-heading"
                className="font-display text-xl font-extrabold uppercase tracking-tight text-ink"
              >
                Explore Other Chapters
              </h2>
              <Link
                href="/clubs"
                className="font-mono text-xs font-bold text-accent hover:underline"
              >
                View all chapters →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {relatedChapters.map((chapter) => {
                const chapterLogo = normalizeSafeExternalUrl(chapter.logoUrl);
                return (
                  <Link
                    key={chapter.slug}
                    href={`/clubs/${encodeURIComponent(chapter.slug)}`}
                    className="group brutal-card-interactive flex flex-col justify-between gap-3 bg-card p-4"
                  >
                    <div className="flex items-start gap-3">
                      {chapterLogo ? (
                        <img
                          src={chapterLogo}
                          alt={`${chapter.name} logo`}
                          className="h-10 w-10 shrink-0 rounded-lg border border-ink/25 bg-white object-contain p-1"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ink/25 bg-sand font-mono text-xs font-bold text-ink">
                          {getClubMonogram(chapter.shortName, chapter.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[10px] font-semibold uppercase text-zinc-500">
                          {chapter.category}
                        </p>
                        <h3 className="line-clamp-2 text-sm font-bold text-ink transition group-hover:text-accent">
                          {chapter.name}
                        </h3>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-zinc-600 group-hover:text-accent">
                      <span>View profile</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
