import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { absoluteSiteUrl } from "@/lib/site-url";
import { ArrowUpRight, Award, Mail } from "@/lib/icons";
import { formatFestivalCount, type SponsorRecord } from "@/lib/site-content";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  return {
    title: `Sponsors & Partners — ${config.edition.brandName} ${config.edition.year}`,
    description: `Explore Zephyr ${config.edition.year} festival partners and sponsorship opportunities at TCET Mumbai. ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")} across ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")}.`,
    alternates: { canonical: absoluteSiteUrl("/sponsors") },
  };
}

function SponsorLogoTile({ sponsor }: { sponsor: SponsorRecord }) {
  return (
    <article className="brutal-card flex flex-col justify-between bg-card p-5">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="pill-chip">{sponsor.categoryLabel}</span>
          <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-800">
            Partner
          </span>
        </div>

        <div className="flex h-24 items-center justify-center rounded-xl border border-ink/15 bg-canvas px-4">
          {sponsor.logoUrl ? (
            <img
              src={sponsor.logoUrl}
              alt={sponsor.logoAlt || `${sponsor.name} logo`}
              className="max-h-14 w-auto max-w-full object-contain"
              loading="lazy"
            />
          ) : (
            <span className="text-center font-display text-xl font-extrabold uppercase tracking-tight text-ink">
              {sponsor.name}
            </span>
          )}
        </div>

        <div>
          <h3 className="font-display text-lg font-bold text-ink">{sponsor.name}</h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">
            {sponsor.contribution}
          </p>
        </div>
      </div>

      {sponsor.websiteUrl && (
        <div className="mt-4 border-t border-ink/10 pt-3">
          <a
            href={sponsor.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-mono text-xs font-bold text-accent hover:underline"
          >
            <span>Visit Partner</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        </div>
      )}
    </article>
  );
}

export default async function SponsorsPage() {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  const visibleSponsors = config.sponsors.filter((s) => s.visible);

  return (
    <>
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />

      <main id="main-content" className="page-shell space-y-10">
        {/* Intro + Sponsor Inquiry CTA */}
        <section className="brutal-card bg-card p-6 sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-3">
              <span className="pill-accent">Partnerships &amp; Sponsors</span>
              <h1 className="page-title">Zephyr Sponsor Showcase</h1>
              <p className="page-subtitle">
                {config.sponsorInquiryNote || "Sponsorship details will be available soon."}
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col">
              {config.sponsorInquiryEmail && (
                <a
                  href={`mailto:${config.sponsorInquiryEmail}?subject=Zephyr%20${config.edition.year}%20Sponsorship%20Inquiry`}
                  className="btn-brand px-5 py-3 text-xs font-bold"
                >
                  <Mail size={14} aria-hidden="true" />
                  <span>Inquire: {config.sponsorInquiryEmail}</span>
                </a>
              )}
              <span className="text-center font-mono text-[11px] text-zinc-500">
                Title · Powered By · Associate · Chapter Stalls
              </span>
            </div>
          </div>
        </section>

        {/* Festival partners */}
        <section aria-labelledby="current-sponsors-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="current-sponsors-heading"
              className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink"
            >
              Festival Partners
            </h2>
            <span className="pill-chip">{visibleSponsors.length} partners</span>
          </div>

          {visibleSponsors.length === 0 ? (
            <div className="brutal-card bg-sand/75 p-8 text-center">
              <Award size={28} className="mx-auto text-accent" aria-hidden="true" />
              <h3 className="mt-3 font-display text-xl font-bold text-ink">
                Sponsor Announcements Coming Soon
              </h3>
              <p className="mx-auto mt-2 max-w-xl text-sm text-zinc-700">
                {config.sponsorInquiryNote || "Sponsorship details will be available soon."}
              </p>
              {config.sponsorInquiryEmail && (
                <a
                  href={`mailto:${config.sponsorInquiryEmail}?subject=Zephyr%20${config.edition.year}%20Sponsorship`}
                  className="btn-primary mt-5 px-5 py-2.5 text-xs"
                >
                  Become a Sponsor →
                </a>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleSponsors.map((sponsor) => (
                <SponsorLogoTile key={sponsor.id} sponsor={sponsor} />
              ))}
            </div>
          )}
        </section>
      </main>

      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
