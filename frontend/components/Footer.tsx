import Link from "next/link";
import { MapPin, Mail, Globe, ArrowUpRight } from "@/lib/icons";
import {
  DEFAULT_ZEPHYR_2027_CONFIG,
  formatFestivalCount,
  type FestivalTotals,
  type SiteConfig,
} from "@/lib/site-content";
import { BrandMark } from "./BrandMark";

export default function Footer({
  config = DEFAULT_ZEPHYR_2027_CONFIG,
  festivalTotals,
}: {
  config?: SiteConfig;
  festivalTotals?: FestivalTotals;
}) {
  const { edition, venue, socialLinks, institution } = config;
  const visibleSocials = socialLinks.filter((s) => s.visible && s.href);

  return (
    <footer className="mt-16 border-t-2 border-ink bg-sand/65 text-ink">
      <div className="editorial-shell py-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column */}
          <div className="space-y-4">
            <Link href="/" className="group inline-flex items-center">
              <BrandMark
                year={edition.year}
                logoAssetUrl={config.hero.logoAssetUrl}
                logoAlt={config.hero.logoAlt}
              />
            </Link>
            <p className="text-xs leading-relaxed text-zinc-700">
              {edition.tagline}
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-ink/20 bg-card px-2.5 py-1 font-mono text-[11px] font-semibold text-ink">
              <span>{edition.editionLabel}</span>
            </div>
          </div>

          {/* Public Festival Routes */}
          <div className="space-y-3">
            <h2 className="font-mono text-xs font-bold uppercase tracking-widest text-ink">
              Festival
            </h2>
            <ul className="space-y-2 text-xs font-medium text-zinc-700">
              <li>
                <Link href="/" className="hover:text-accent hover:underline">
                  Home ({edition.year})
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-accent hover:underline">
                  About Zephyr &amp; TSDW
                </Link>
              </li>
              <li>
                <Link href="/events" className="hover:text-accent hover:underline">
                  Events Directory
                  {festivalTotals && (
                    <> ({formatFestivalCount(festivalTotals.publishedEventCount, "event", "Event count unavailable")})</>
                  )}
                </Link>
              </li>
              <li>
                <Link href="/clubs" className="hover:text-accent hover:underline">
                  Chapters &amp; Clubs
                  {festivalTotals && (
                    <> ({formatFestivalCount(festivalTotals.publishedChapterCount, "chapter", "Chapter count unavailable")})</>
                  )}
                </Link>
              </li>
              <li>
                <Link href="/sponsors" className="hover:text-accent hover:underline">
                  Sponsors &amp; Partners
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-accent hover:underline">
                  Helplines &amp; Contacts
                </Link>
              </li>
            </ul>
          </div>

          {/* Participant & Organizer Flows */}
          <div className="space-y-3">
            <h2 className="font-mono text-xs font-bold uppercase tracking-widest text-ink">
              Participation &amp; Access
            </h2>
            <ul className="space-y-2 text-xs font-medium text-zinc-700">
              <li>
                <Link href="/register" className="hover:text-accent hover:underline">
                  Register for an Event
                </Link>
              </li>
              <li>
                <Link
                  href="/my-registrations"
                  className="hover:text-accent hover:underline"
                >
                  My Registrations &amp; Entry Pass
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-accent hover:underline">
                  Club Organizer Sign In
                </Link>
              </li>
              <li>
                <Link href="/pr" className="hover:text-accent hover:underline">
                  PR Team Portal
                </Link>
              </li>
              <li>
                <Link href="/signup" className="hover:text-accent hover:underline">
                  Onboard a Chapter / Club
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-accent hover:underline">
                  Organizer Dashboard
                </Link>
              </li>
            </ul>
          </div>

          {/* Campus Venue & Socials */}
          <div className="space-y-3">
            <h2 className="font-mono text-xs font-bold uppercase tracking-widest text-ink">
              Campus &amp; Socials
            </h2>
            <div className="space-y-2 text-xs text-zinc-700">
              <p className="flex items-start gap-2">
                <MapPin size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  <strong className="block font-semibold text-ink">
                    {institution.shortName}
                  </strong>
                  {venue.addressLine}
                </span>
              </p>
              {venue.mapLink && (
                <a
                  href={venue.mapLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-accent hover:underline"
                >
                  <span>Open Campus Map</span>
                  <ArrowUpRight size={12} aria-hidden="true" />
                </a>
              )}
            </div>

            {visibleSocials.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {visibleSocials.map((social) => {
                  const isMail = social.href.startsWith("mailto:");
                  return (
                    <a
                      key={social.id}
                      href={social.href}
                      target={isMail ? undefined : "_blank"}
                      rel={isMail ? undefined : "noopener noreferrer"}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-ink/25 bg-card px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink transition hover:border-ink hover:bg-white"
                    >
                      {isMail ? (
                        <Mail size={12} aria-hidden="true" />
                      ) : (
                        <Globe size={12} aria-hidden="true" />
                      )}
                      <span>{social.handle || social.label}</span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-ink/15 pt-6 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-mono">
            © {edition.copyrightRange} {edition.brandName} · Organized by TSDW,{" "}
            {institution.shortName}.
          </p>
          <p className="font-mono text-[11px] text-zinc-500">
            {edition.datesSummary}
          </p>
        </div>
      </div>
    </footer>
  );
}
