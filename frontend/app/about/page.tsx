import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { formatFestivalCount } from "@/lib/site-content";
import { absoluteSiteUrl } from "@/lib/site-url";
import { ArrowRight, ArrowUpRight, Building2, MapPin, ShieldCheck, Sparkles } from "@/lib/icons";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  return {
    title: `About ${config.edition.brandName} ${config.edition.year}`,
    description: `Story, ${config.edition.year} theme, TSDW Council, and Thakur College of Engineering & Technology heritage since ${config.aboutStory.foundedYear}. ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")} and ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")}.`,
    alternates: { canonical: absoluteSiteUrl("/about") },
  };
}

export default async function AboutPage() {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  const { edition, aboutStory, theme, stats, institution } = config;

  return (
    <>
      <Header
        editionYear={edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />

      <main id="main-content" className="page-shell space-y-10">
        {/* Editorial Intro */}
        <section className="brutal-card bg-card p-6 sm:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill-accent">Established {aboutStory.foundedYear}</span>
            <span className="pill-chip">{edition.editionLabel}</span>
          </div>
          <h1 className="page-title mt-4">{aboutStory.headline}</h1>
          <p className="page-subtitle">{aboutStory.lead}</p>

          <div className="mt-6 space-y-4 border-t border-ink/15 pt-6 text-sm leading-relaxed text-zinc-700 sm:text-base">
            {aboutStory.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </section>

        {/* Editable Statistics */}
        {stats.some((s) => s.visible) && (
          <section aria-labelledby="about-stats-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="about-stats-heading"
                className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink"
              >
                Zephyr {edition.year} By The Numbers
              </h2>
              <span className="font-mono text-xs text-zinc-600">
                Editable in Platform Super Admin CMS
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {stats
                .filter((s) => s.visible)
                .map((stat) => (
                  <div key={stat.id} className="brutal-card bg-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                        {stat.label}
                      </span>
                      {stat.confirmationStatus === "pending_2027" && (
                        <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-900">
                          2027 TBA
                        </span>
                      )}
                    </div>
                    <p className="mt-2 font-display text-4xl font-extrabold text-ink">
                      {stat.value}
                    </p>
                    <p className="mt-1 text-xs text-zinc-600">{stat.helper}</p>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* 2027 Theme Chapter */}
        <section
          aria-labelledby="theme-chapter-heading"
          className="brutal-card overflow-hidden bg-ink text-white"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="space-y-5 p-6 sm:p-10 lg:col-span-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-400 bg-accent px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                  <Sparkles size={12} aria-hidden="true" />
                  <span>{theme.year} Theme Chapter</span>
                </span>
                {theme.confirmationStatus === "pending_2027" && (
                  <span className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                    Editable Baseline · Awaiting Official 2027 Sign-Off
                  </span>
                )}
              </div>

              <h2
                id="theme-chapter-heading"
                className="font-display text-3xl font-extrabold uppercase tracking-tight text-white sm:text-4xl"
              >
                {theme.name}
              </h2>
              <p className="font-mono text-xs uppercase tracking-wider text-brand-300">
                {theme.subtitle}
              </p>
              <p className="text-sm leading-relaxed text-zinc-200 sm:text-base">
                {theme.longDescription}
              </p>

              {theme.legacyReferenceNote && (
                <p className="rounded-lg border border-zinc-700 bg-zinc-900/90 p-3 font-mono text-[11px] text-zinc-300">
                  {theme.legacyReferenceNote}
                </p>
              )}

              {theme.relatedCategories.length > 0 && (
                <div className="space-y-2 pt-2">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                    Theme-Connected Event Categories
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {theme.relatedCategories.map((cat) => (
                      <Link
                        key={cat}
                        href={`/events?category=${encodeURIComponent(cat)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-1.5 font-mono text-xs font-semibold text-white transition hover:border-brand-400 hover:bg-accent"
                      >
                        <span>{cat}</span>
                        <ArrowRight size={12} aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between border-t-2 border-zinc-800 bg-zinc-900 p-6 sm:p-8 lg:col-span-4 lg:border-l-2 lg:border-t-0">
              {theme.visualUrl ? (
                <img
                  src={theme.visualUrl}
                  alt={theme.visualAlt || theme.name}
                  className="h-56 w-full rounded-xl border border-zinc-700 object-cover"
                />
              ) : (
                <div className="flex h-56 flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-700 bg-zinc-950 p-6 text-center">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-brand-300">
                    Theme Artwork Slot
                  </span>
                  <p className="mt-2 font-display text-2xl font-extrabold uppercase text-white">
                    {edition.year}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Upload official {edition.year} theme artwork via Admin CMS.
                  </p>
                </div>
              )}

              <Link
                href="/events"
                className="mt-6 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border-2 border-white bg-white px-4 py-2 text-xs font-bold text-ink transition hover:bg-brand-100"
              >
                <span>Browse Theme Events</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* TSDW Council & Institution */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="brutal-card space-y-4 bg-card p-6 sm:p-8">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-accent" aria-hidden="true" />
              <span className="pill-chip">Organizing Council</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink">
              {institution.tsdwTitle}
            </h2>
            <p className="text-sm leading-relaxed text-zinc-700">
              {institution.tsdwDescription}
            </p>
            <div className="pt-2">
              <Link href="/clubs" className="btn-secondary px-4 py-2 text-xs">
                {festivalTotals.publishedChapterCount === null
                  ? "Chapter count unavailable"
                  : `Meet All ${festivalTotals.publishedChapterCount} Chapters`}{" "}
                →
              </Link>
            </div>
          </div>

          <div className="brutal-card space-y-4 bg-sand/75 p-6 sm:p-8">
            <div className="flex items-center gap-2">
              <Building2 size={18} className="text-accent" aria-hidden="true" />
              <span className="pill-chip">Host Institution</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink">
              {institution.name}
            </h2>
            <p className="flex items-start gap-2 text-sm text-zinc-700">
              <MapPin size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              <span>
                {institution.address}
                <br />
                {institution.cityPin}
              </span>
            </p>

            {institution.accreditationConfirmed ? (
              <p className="rounded-lg border border-ink/20 bg-card p-3 text-xs leading-relaxed text-zinc-700">
                {institution.accreditationNote}
              </p>
            ) : (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 font-mono text-[11px] text-amber-900">
                Accreditation &amp; affiliation statement is pending organizer confirmation in Admin CMS before public display.
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              {institution.mapLink && (
                <a
                  href={institution.mapLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  <span>Campus Map</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              )}
              <Link href="/contact" className="btn-primary px-4 py-2 text-xs">
                Contact Campus Desk
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
