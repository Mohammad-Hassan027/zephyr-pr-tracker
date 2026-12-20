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
    description: `Explore Zephyr ${config.edition.year} partner tiers, sponsorship opportunities, and past festival sponsors at TCET Mumbai. ${formatFestivalCount(festivalTotals.publishedEventCount, "published event", "Event count unavailable")} across ${formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")}.`,
    alternates: { canonical: absoluteSiteUrl("/sponsors") },
  };
}

function SponsorLogoTile({ sponsor }: { sponsor: SponsorRecord }) {
  return (
    <article className="brutal-card flex flex-col justify-between bg-card p-5">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="pill-chip">{sponsor.categoryLabel}</span>
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
              sponsor.confirmationStatus === "confirmed_2027"
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-zinc-300 bg-sand text-zinc-700"
            }`}
          >
            {sponsor.confirmationStatus === "confirmed_2027"
              ? `${sponsor.editionYear} Partner`
              : `${sponsor.editionYear} Archive`}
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

  const confirmedSponsors = visibleSponsors.filter(
    (s) => s.confirmationStatus === "confirmed_2027",
  );
  const pastSponsors = visibleSponsors.filter(
    (s) => s.confirmationStatus !== "confirmed_2027",
  );

  const tierLabel = (tier: SponsorRecord["tier"]) => {
    switch (tier) {
      case "title":
        return "Title Sponsor";
      case "powered_by":
        return "Powered By";
      case "associate":
        return "Associate Sponsors";
      case "event_partner":
        return "Event Partners";
      default:
        return "Past Festival Partners";
    }
  };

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
              <h1 className="page-title">
                Zephyr {config.edition.year} Sponsor Showcase
              </h1>
              <p className="page-subtitle">
                {config.sponsorInquiryNote}
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col">
              <a
                href={`mailto:${config.sponsorInquiryEmail}?subject=Zephyr%20${config.edition.year}%20Sponsorship%20Inquiry`}
                className="btn-brand px-5 py-3 text-xs font-bold"
              >
                <Mail size={14} aria-hidden="true" />
                <span>Inquire: {config.sponsorInquiryEmail}</span>
              </a>
              <span className="text-center font-mono text-[11px] text-zinc-500">
                Title · Powered By · Associate · Chapter Stalls
              </span>
            </div>
          </div>
        </section>

        {/* Current 2027 Confirmed Sponsors */}
        <section aria-labelledby="current-sponsors-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="current-sponsors-heading"
              className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink"
            >
              {config.edition.year} Confirmed Sponsors
            </h2>
            <span className="pill-chip">
              {confirmedSponsors.length} confirmed
            </span>
          </div>

          {confirmedSponsors.length === 0 ? (
            <div className="brutal-card bg-sand/75 p-8 text-center">
              <Award size={28} className="mx-auto text-accent" aria-hidden="true" />
              <h3 className="mt-3 font-display text-xl font-bold text-ink">
                {config.edition.year} Official Sponsors Pending Confirmation
              </h3>
              <p className="mx-auto mt-2 max-w-xl text-sm text-zinc-700">
                No company is listed as a confirmed {config.edition.year} sponsor until signed off by the TSDW sponsorship committee. Historical partners from previous editions are showcased below for reference.
              </p>
              <a
                href={`mailto:${config.sponsorInquiryEmail}?subject=Zephyr%20${config.edition.year}%20Sponsorship`}
                className="btn-primary mt-5 px-5 py-2.5 text-xs"
              >
                Become a {config.edition.year} Sponsor →
              </a>
            </div>
          ) : (
            <div className="space-y-6">
              {(["title", "powered_by", "associate", "event_partner"] as const).map(
                (tier) => {
                  const tierItems = confirmedSponsors.filter((s) => s.tier === tier);
                  if (tierItems.length === 0) return null;
                  return (
                    <div key={tier} className="space-y-3">
                      <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-600">
                        {tierLabel(tier)}
                      </h3>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {tierItems.map((sponsor) => (
                          <SponsorLogoTile key={sponsor.id} sponsor={sponsor} />
                        ))}
                      </div>
                    </div>
                  );
                },
              )}
            </div>
          )}
        </section>

        {/* Past / Migration Sponsors */}
        {pastSponsors.length > 0 && (
          <section aria-labelledby="past-sponsors-heading" className="space-y-4">
            <div className="border-b-2 border-ink/15 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="past-sponsors-heading"
                  className="font-display text-2xl font-extrabold uppercase tracking-tight text-ink"
                >
                  Past Sponsors &amp; Migration Archive
                </h2>
                <span className="pill-chip">
                  {pastSponsors.length} historical partners
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-600">
                Migrated from the 2026 Zephyr reference portal. Listed for historical recognition only; does not imply active {config.edition.year} sponsorship without organizer confirmation.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pastSponsors.map((sponsor) => (
                <SponsorLogoTile key={sponsor.id} sponsor={sponsor} />
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
