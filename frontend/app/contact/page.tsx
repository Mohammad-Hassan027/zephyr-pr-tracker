import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { formatFestivalCount } from "@/lib/site-content";
import { getPublishedSiteConfig } from "@/lib/site-content/server";
import { absoluteSiteUrl } from "@/lib/site-url";
import { ContactDirectoryClient } from "./ContactDirectoryClient";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { config, festivalTotals } = await getPublishedSiteConfig();
  return {
    title: `Contacts & Helplines — ${config.edition.brandName} ${config.edition.year}`,
    description: `Reach Zephyr ${config.edition.year} technical, registration, outreach, venue, and chapter coordinators at ${config.institution.shortName}. ${formatFestivalCount(festivalTotals.publishedChapterCount, "participating chapter", "Chapter count unavailable")}.`,
    alternates: { canonical: absoluteSiteUrl("/contact") },
  };
}

export default async function ContactPage() {
  const { config, festivalTotals } = await getPublishedSiteConfig();

  return (
    <>
      <Header
        editionYear={config.edition.year}
        logoAssetUrl={config.hero.logoAssetUrl}
        logoAlt={config.hero.logoAlt}
        festivalTotals={festivalTotals}
      />

      <main id="main-content" className="page-shell space-y-8">
        <section className="brutal-card bg-card p-6 sm:p-8">
          <span className="pill-accent">Helplines &amp; Chapter Desks</span>
          <h1 className="page-title mt-3">
            Zephyr {config.edition.year} Contact Directory
          </h1>
          <p className="page-subtitle">
            Direct tap-to-call and email desks for technical support, registration verification, outreach delegations, venue help, and participating chapters. Super admins can update coordinator numbers live from the Platform Console.
          </p>
        </section>

        <ContactDirectoryClient
          contacts={config.contacts}
          socialLinks={config.socialLinks}
        />
      </main>

      <Footer config={config} festivalTotals={festivalTotals} />
    </>
  );
}
