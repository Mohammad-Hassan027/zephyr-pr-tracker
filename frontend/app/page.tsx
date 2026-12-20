import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { CountdownBanner } from "@/components/CountdownBanner";
import { BrandMark } from "@/components/BrandMark";
import { backendUrl } from "@/lib/server-auth";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import { isEventPubliclyVisible } from "@/lib/event-lifecycle";
import type { EventItem } from "@/lib/api/types";
import type { PublicClub } from "@/lib/api/types";
import { formatFestivalCount } from "@/lib/site-content";
import {
  filterPublicEvents,
  mergeChapterProfiles,
} from "@/lib/site-content";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { toDiscoveryEvent } from "@/lib/events-directory";
import { absoluteSiteUrl } from "@/lib/site-url";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Calendar,
  MapPin,
  Sparkles,
  Ticket,
} from "@/lib/icons";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  const totalsDescription = [
    formatFestivalCount(
      festivalTotals.publishedEventCount,
      "published event",
      "Event count unavailable",
    ),
    formatFestivalCount(
      festivalTotals.publishedChapterCount,
      "chapter",
      "Chapter count unavailable",
    ),
  ].join(" and ");
  return {
    title: `${config.edition.brandName} ${config.edition.year} | Official Techfest & Event Registration — ${config.institution.shortName}`,
    description: `${config.edition.tagline} ${config.edition.datesSummary}. ${totalsDescription}.`,
    alternates: {
      canonical: absoluteSiteUrl("/"),
    },
    openGraph: {
      title: `${config.edition.brandName} ${config.edition.year} — ${config.theme.name}`,
      description: `${config.theme.shortDescription} ${totalsDescription}.`,
      url: absoluteSiteUrl("/"),
    },
  };
}

async function fetchLiveEvents(): Promise<EventItem[]> {
  try {
    const res = await fetch(backendUrl("/events"), {
      next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
    });
    if (!res.ok) return [];
    const raw = (await res.json()) as EventItem[];
    if (!Array.isArray(raw)) return [];
    return raw.filter((ev) => isEventPubliclyVisible(ev));
  } catch {
    return [];
  }
}

async function fetchLiveClubs(): Promise<PublicClub[]> {
  try {
    const res = await fetch(backendUrl("/clubs"), {
      next: { revalidate: 60, tags: [PUBLIC_CATALOG_TAG] },
    });
    if (!res.ok) return [];
    const clubs = (await res.json()) as PublicClub[];
    return Array.isArray(clubs) ? clubs : [];
  } catch (error) {
    console.error("Failed to load public clubs for homepage:", error);
    return [];
  }
}

export default async function HomePage() {
  const [{ config, festivalTotals }, liveEvents, liveClubs] = await Promise.all([
    getPublishedSiteConfig(),
    fetchLiveEvents(),
    fetchLiveClubs(),
  ]);

  const catalogEvents = filterPublicEvents(liveEvents);
  const discoveryEvents = catalogEvents.map((ev) => toDiscoveryEvent(ev));

  const featuredBySlug = config.featuredEventSlugs
    .map((slug) =>
      discoveryEvents.find(
        (ev) => ev.slug.toLowerCase() === slug.trim().toLowerCase(),
      ),
    )
    .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev));

  const featuredEvents =
    featuredBySlug.length > 0
      ? featuredBySlug.slice(0, 4)
      : discoveryEvents.slice(0, 4);

  const liveOpenCount = festivalTotals.publishedEventCount;
  const liveClubSlugs = new Set(liveClubs.map((club) => club.slug.toLowerCase()));
  const visibleChapters = mergeChapterProfiles(
    liveClubs,
    config.chapters.filter((chapter) =>
      liveClubSlugs.has(chapter.slug.toLowerCase()),
    ),
  );
  const confirmed2027Sponsors = config.sponsors.filter(
    (s) => s.visible && s.confirmationStatus === "confirmed_2027",
  );
  const historicalSponsorsCount = config.sponsors.filter(
    (s) => s.visible && s.confirmationStatus === "historical_2026",
  ).length;

  const eventOrgJsonLd = {
    "@context": "https://schema.org",
    "@type": "Festival",
    name: `${config.edition.brandName} ${config.edition.year}`,
    description: `${config.edition.tagline} ${formatFestivalCount(
      festivalTotals.publishedEventCount,
      "published event",
      "Event count unavailable",
    )}; ${formatFestivalCount(
      festivalTotals.publishedChapterCount,
      "chapter",
      "Chapter count unavailable",
    )}.`,
    numberOfEvents: festivalTotals.publishedEventCount ?? undefined,
    url: absoluteSiteUrl("/"),
    organizer: {
      "@type": "Organization",
      name: config.institution.tsdwTitle,
      parentOrganization: {
        "@type": "CollegeOrUniversity",
        name: config.institution.name,
      },
    },
    location: {
      "@type": "Place",
      name: config.venue.name,
      address: {
        "@type": "PostalAddress",
        streetAddress: config.venue.addressLine,
        addressLocality: "Mumbai",
        postalCode: "400101",
        addressCountry: "IN",
      },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(eventOrgJsonLd) }}
      />

      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />

      <main id="main-content" className="editorial-shell space-y-12 py-6 sm:space-y-16 sm:py-10">
        {/* HERO SECTION */}
        <section aria-labelledby="hero-title" className="brutal-card overflow-hidden bg-card">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Editorial Column */}
            <div className="flex flex-col justify-between space-y-6 p-6 sm:p-10 lg:col-span-8 lg:border-r-2 lg:border-ink">
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="pill-accent">{config.hero.eyebrow}</span>
                  <span className="pill-chip">{config.edition.editionLabel}</span>
                  {config.edition.confirmationStatus === "pending_2027" && (
                    <span className="rounded-md border border-amber-400 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                      {config.edition.year} Schedule Preview · Editable in Platform Console
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-4">
                  <BrandMark
                    year={config.edition.year}
                    logoAssetUrl={config.hero.logoAssetUrl}
                    logoAlt={config.hero.logoAlt}
                  />
                </div>

                <h1
                  id="hero-title"
                  className="font-display text-4xl font-extrabold uppercase leading-[0.96] tracking-tight text-ink sm:text-6xl lg:text-7xl"
                >
                  {config.hero.title}
                </h1>

                <div className="rounded-xl border-2 border-ink bg-sand/75 p-4">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent">
                    {config.edition.year} Theme
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-ink sm:text-xl">
                    {config.theme.name}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-700">
                    {config.hero.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  href={config.hero.primaryCtaHref}
                  className="btn-brand min-h-12 px-6 py-3 text-sm font-bold"
                >
                  <span>{config.hero.primaryCtaLabel}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link
                  href={config.hero.secondaryCtaHref}
                  className="btn-secondary min-h-12 px-6 py-3 text-sm font-bold"
                >
                  <Ticket size={16} aria-hidden="true" />
                  <span>{config.hero.secondaryCtaLabel}</span>
                </Link>
                <Link
                  href="/about"
                  className="inline-flex min-h-10 items-center gap-1 px-2 text-xs font-bold uppercase tracking-wider text-ink underline decoration-2 underline-offset-4 hover:text-accent"
                >
                  <span>About Zephyr</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Right Festival Poster / Operational Pulse Column */}
            <div className="flex flex-col justify-between bg-sand/60 p-6 sm:p-8 lg:col-span-4">
              {config.hero.heroImageUrl ? (
                <div className="mb-6 overflow-hidden rounded-xl border-2 border-ink bg-white">
                  <img
                    src={config.hero.heroImageUrl}
                    alt={config.hero.heroImageAlt}
                    className="h-56 w-full object-cover"
                  />
                </div>
              ) : (
                <div className="mb-6 rounded-xl border-2 border-ink bg-ink p-5 text-white [container-type:inline-size]">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-widest text-brand-300">
                    <span>{config.edition.year} Edition</span>
                    <span>Est. 2004</span>
                  </div>
                  <div className="mt-4 min-w-0 break-words font-display text-[clamp(1.25rem,10.4cqw,3rem)] font-extrabold uppercase leading-none tracking-tight">
                    {festivalTotals.publishedEventCount === null
                      ? "Event count unavailable"
                      : `${festivalTotals.publishedEventCount} ${config.edition.eventCountLabel}`}
                  </div>
                  <p className="mt-2 font-mono text-xs text-zinc-300">
                    {festivalTotals.publishedChapterCount === null
                      ? "Chapter count unavailable"
                      : `${festivalTotals.publishedChapterCount} ${config.edition.chapterCountLabel}`}
                  </p>
                  <div className="mt-5 grid grid-cols-2 gap-2 border-t border-zinc-800 pt-4 text-xs">
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-zinc-400">
                        Live Open Now
                      </span>
                      <span className="font-mono text-base font-bold text-white">
                        {liveOpenCount === null
                          ? "Event count unavailable"
                          : `${liveOpenCount} ${liveOpenCount === 1 ? "event" : "events"}`}
                      </span>
                    </div>
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-zinc-400">
                        Prize Pool
                      </span>
                      <span className="font-mono text-base font-bold text-brand-300">
                        {config.stats.find((s) => s.id === "prize-pool")?.value || "TBA"}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div className="rounded-xl border-2 border-ink bg-card p-4">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    Dates &amp; Registration Window
                  </p>
                  <p className="mt-1 font-semibold text-ink">
                    {config.edition.datesSummary}
                  </p>
                  <p className="mt-1 text-zinc-600">
                    {config.edition.registrationWindowSummary}
                  </p>
                </div>

                <div className="rounded-xl border-2 border-ink bg-card p-4">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    Venue
                  </p>
                  <p className="mt-1 font-semibold text-ink">{config.venue.name}</p>
                  <p className="mt-0.5 text-zinc-600">{config.venue.addressLine}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* COUNTDOWN & REGISTRATION NOTICE */}
        <div className="space-y-4">
          <CountdownBanner countdown={config.countdown} />
          {config.registrationNotice && (
            <div
              role="note"
              className="flex flex-col gap-2 rounded-xl border-2 border-ink bg-accentSoft px-5 py-3.5 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="font-medium">
                <strong className="font-mono uppercase tracking-wider text-brand-800 mr-2">
                  Notice:
                </strong>
                {config.registrationNotice}
              </p>
              <Link
                href="/my-registrations"
                className="shrink-0 font-mono text-xs font-bold text-brand-800 underline underline-offset-4 hover:text-ink"
              >
                Track My Registrations →
              </Link>
            </div>
          )}
        </div>

        {/* 4 CORE REFERENCE ENTRY CARDS */}
        <section aria-labelledby="entry-points-heading" className="space-y-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="pill-chip">Festival Architecture</span>
              <h2
                id="entry-points-heading"
                className="mt-2 font-display text-2xl font-extrabold uppercase tracking-tight text-ink sm:text-3xl"
              >
                Navigate Zephyr {config.edition.year}
              </h2>
            </div>
            <p className="text-xs text-zinc-600">
              Every section connects directly to live festival operations.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {config.homepageCards.map((card) => (
              <Link
                key={card.id}
                href={card.href}
                className="brutal-card-interactive group flex flex-col justify-between p-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-extrabold text-accent">
                      /{card.indexLabel}
                    </span>
                    <span className="pill-chip">{card.tag}</span>
                  </div>
                  <h3 className="font-display text-xl font-bold text-ink group-hover:text-accent transition">
                    {card.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-zinc-600">
                    {card.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-ink/15 pt-3 font-mono text-xs font-bold text-ink group-hover:text-accent">
                  <span>{card.ctaLabel}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* PRIZE POOL & STATS HIGHLIGHT */}
        {config.stats.some((s) => s.visible) && (
          <section aria-labelledby="stats-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="stats-heading"
                className="font-display text-xl font-extrabold uppercase tracking-tight text-ink sm:text-2xl"
              >
                Scale &amp; Prize Pool Highlight
              </h2>
              <Link
                href="/about"
                className="font-mono text-xs font-bold text-accent hover:underline"
              >
                Full Heritage &amp; Stats →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {config.stats
                .filter((stat) => stat.visible)
                .map((stat) => (
                  <div key={stat.id} className="brutal-card bg-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                        {stat.label}
                      </span>
                      {stat.confirmationStatus === "pending_2027" && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-900">
                          TBA
                        </span>
                      )}
                    </div>
                    <p className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
                      {stat.value}
                    </p>
                    <p className="mt-1 text-xs text-zinc-600">{stat.helper}</p>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* FEATURED EVENTS */}
        {featuredEvents.length > 0 && (
          <section aria-labelledby="featured-events-heading" className="space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <span className="pill-accent">
                  <Sparkles size={11} aria-hidden="true" />
                  <span>Featured Highlights</span>
                </span>
                <h2
                  id="featured-events-heading"
                  className="mt-2 font-display text-2xl font-extrabold uppercase tracking-tight text-ink sm:text-3xl"
                >
                  Flagship Competitions &amp; Arenas
                </h2>
              </div>
              <Link
                href="/events"
                className="btn-secondary px-4 py-2 text-xs font-bold"
              >
                {festivalTotals.publishedEventCount === null
                  ? "View Published Events"
                  : `View All ${festivalTotals.publishedEventCount} Events`}{" "}
                →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {featuredEvents.map((ev) => (
                <article
                  key={ev.slug}
                  className="brutal-card flex flex-col justify-between p-5 sm:p-6"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="pill-chip">
                        {ev.clubName || "Zephyr Chapter"}
                      </span>
                      <span className="rounded-md border border-ink/20 bg-sand px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                        {ev.availability.label}
                      </span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-ink">
                      <Link
                        href={ev.detailHref}
                        className="hover:text-accent hover:underline"
                      >
                        {ev.name}
                      </Link>
                    </h3>
                    {ev.description && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600 sm:text-sm">
                        {ev.description}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-3 font-mono text-xs text-zinc-700">
                      {ev.venue && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={12} aria-hidden="true" />
                          <span>{ev.venue}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 font-bold text-ink">
                        <Calendar size={12} aria-hidden="true" />
                        <span>{ev.formattedDate || "2027 Date TBA"}</span>
                      </span>
                      {ev.prizeLabel && (
                        <span className="inline-flex items-center gap-1 font-bold text-accent">
                          <Award size={12} aria-hidden="true" />
                          <span>{ev.prizeLabel}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-4">
                    <span className="font-mono text-sm font-extrabold text-ink">
                      {ev.feeLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <Link
                        href={ev.detailHref}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Details
                      </Link>
                      {ev.canRegister && (
                        <Link
                          href={ev.registerHref}
                          className="btn-brand px-3 py-1.5 text-xs"
                        >
                          Register
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* CHAPTER & COMMITTEE STRIP */}
        {visibleChapters.length > 0 && (
          <section aria-labelledby="chapters-strip-heading" className="brutal-card bg-card p-6 sm:p-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <span className="pill-chip">
                  {festivalTotals.publishedChapterCount === null
                    ? "Chapter count unavailable"
                    : `${festivalTotals.publishedChapterCount} Student Chapters & Committees`}
                </span>
                <h2
                  id="chapters-strip-heading"
                  className="mt-2 font-display text-2xl font-extrabold uppercase tracking-tight text-ink"
                >
                  Participating Chapters &amp; Committees
                </h2>
              </div>
              <Link
                href="/clubs"
                className="font-mono text-xs font-bold text-accent hover:underline"
              >
                {festivalTotals.publishedChapterCount === null
                  ? "Explore Chapters"
                  : `Explore All ${festivalTotals.publishedChapterCount} Chapters`}{" "}
                →
              </Link>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {visibleChapters.map((ch) => (
                <Link
                  key={ch.slug}
                  href={`/clubs/${encodeURIComponent(ch.slug)}`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border-2 border-ink bg-canvas px-3 py-1.5 font-mono text-xs font-bold text-ink transition hover:-translate-y-0.5 hover:bg-accent hover:text-white"
                >
                  <span>{ch.shortName}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* SPONSOR STRIP & VENUE BLOCK */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sponsor Strip */}
          <div className="brutal-card flex flex-col justify-between bg-card p-6 lg:col-span-7">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="pill-chip">Partners &amp; Backers</span>
                <Link
                  href="/sponsors"
                  className="font-mono text-xs font-bold text-accent hover:underline"
                >
                  Sponsors Page →
                </Link>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink">
                {confirmed2027Sponsors.length > 0
                  ? `${config.edition.year} Confirmed Sponsors`
                  : `${config.edition.year} Sponsorships Open`}
              </h2>
              {confirmed2027Sponsors.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
                  {confirmed2027Sponsors.slice(0, 6).map((sponsor) => (
                    <div
                      key={sponsor.id}
                      className="flex min-h-16 items-center justify-center rounded-lg border border-ink/20 bg-canvas p-3 text-center"
                    >
                      {sponsor.logoUrl ? (
                        <img
                          src={sponsor.logoUrl}
                          alt={sponsor.logoAlt || sponsor.name}
                          className="max-h-10 w-auto object-contain"
                          loading="lazy"
                        />
                      ) : (
                        <span className="font-display text-sm font-bold text-ink">
                          {sponsor.name}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-zinc-600">
                  {config.sponsorInquiryNote}{" "}
                  {historicalSponsorsCount > 0 && (
                    <span className="font-mono text-xs text-zinc-500">
                      ({historicalSponsorsCount} past festival partners archived for reference.)
                    </span>
                  )}
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5 border-t border-ink/15 pt-4">
              <Link href="/sponsors" className="btn-secondary px-4 py-2 text-xs">
                {confirmed2027Sponsors.length > 0
                  ? "View All Sponsors"
                  : "View Past Sponsors & Deck"}
              </Link>
              <a
                href={`mailto:${config.sponsorInquiryEmail}?subject=Zephyr%20${config.edition.year}%20Sponsorship%20Inquiry`}
                className="btn-primary px-4 py-2 text-xs"
              >
                Partner With Zephyr {config.edition.year}
              </a>
            </div>
          </div>

          {/* Venue & Campus Block */}
          <div className="brutal-card flex flex-col justify-between bg-sand/75 p-6 lg:col-span-5">
            <div className="space-y-3">
              <span className="pill-chip">Campus Venue</span>
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink">
                {config.venue.name}
              </h2>
              <p className="text-xs font-semibold text-zinc-700">
                {config.venue.campus}
              </p>
              <p className="text-sm text-zinc-700">{config.venue.addressLine}</p>
              <p className="rounded-lg border border-ink/15 bg-card p-3 text-xs leading-relaxed text-zinc-600">
                {config.venue.reportingNote}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-4">
              <span className="font-mono text-[11px] text-zinc-600">
                {config.venue.hoursNote}
              </span>
              {config.venue.mapLink && (
                <a
                  href={config.venue.mapLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <span>Directions</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </section>
      </main>

      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
