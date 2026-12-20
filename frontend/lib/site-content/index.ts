import type { EventItem, PublicClub } from "@/lib/api/types";
import type { SiteConfig, ChapterProfile } from "./schema";
import { DEFAULT_ZEPHYR_2027_CONFIG } from "./zephyr-2027";
import { ZEPHYR_2027_MIGRATION_EVENTS } from "./zephyr-2027-catalog";

export * from "./schema";
export { DEFAULT_ZEPHYR_2027_CONFIG } from "./zephyr-2027";
export { ZEPHYR_2027_MIGRATION_EVENTS } from "./zephyr-2027-catalog";

export function mergeSiteConfig(partial?: Partial<SiteConfig> | null): SiteConfig {
  if (!partial || typeof partial !== "object") {
    return DEFAULT_ZEPHYR_2027_CONFIG;
  }

  return {
    edition: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.edition,
      ...(partial.edition || {}),
    },
    hero: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.hero,
      ...(partial.hero || {}),
    },
    theme: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.theme,
      ...(partial.theme || {}),
      relatedCategories: Array.isArray(partial.theme?.relatedCategories)
        ? partial.theme.relatedCategories
        : DEFAULT_ZEPHYR_2027_CONFIG.theme.relatedCategories,
    },
    countdown: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.countdown,
      ...(partial.countdown || {}),
    },
    homepageCards:
      Array.isArray(partial.homepageCards) && partial.homepageCards.length > 0
        ? partial.homepageCards
        : DEFAULT_ZEPHYR_2027_CONFIG.homepageCards,
    featuredEventSlugs:
      Array.isArray(partial.featuredEventSlugs) && partial.featuredEventSlugs.length > 0
        ? partial.featuredEventSlugs
        : DEFAULT_ZEPHYR_2027_CONFIG.featuredEventSlugs,
    registrationNotice:
      typeof partial.registrationNotice === "string"
        ? partial.registrationNotice
        : DEFAULT_ZEPHYR_2027_CONFIG.registrationNotice,
    aboutStory: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.aboutStory,
      ...(partial.aboutStory || {}),
      paragraphs:
        Array.isArray(partial.aboutStory?.paragraphs) &&
        partial.aboutStory.paragraphs.length > 0
          ? partial.aboutStory.paragraphs
          : DEFAULT_ZEPHYR_2027_CONFIG.aboutStory.paragraphs,
    },
    stats:
      Array.isArray(partial.stats) && partial.stats.length > 0
        ? partial.stats
        : DEFAULT_ZEPHYR_2027_CONFIG.stats,
    institution: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.institution,
      ...(partial.institution || {}),
    },
    venue: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.venue,
      ...(partial.venue || {}),
    },
    socialLinks:
      Array.isArray(partial.socialLinks) && partial.socialLinks.length > 0
        ? partial.socialLinks
        : DEFAULT_ZEPHYR_2027_CONFIG.socialLinks,
    chapters:
      Array.isArray(partial.chapters) && partial.chapters.length > 0
        ? partial.chapters
        : DEFAULT_ZEPHYR_2027_CONFIG.chapters,
    contacts:
      Array.isArray(partial.contacts) && partial.contacts.length > 0
        ? partial.contacts
        : DEFAULT_ZEPHYR_2027_CONFIG.contacts,
    sponsors:
      Array.isArray(partial.sponsors) && partial.sponsors.length > 0
        ? partial.sponsors
        : DEFAULT_ZEPHYR_2027_CONFIG.sponsors,
    sponsorInquiryEmail:
      typeof partial.sponsorInquiryEmail === "string"
        ? partial.sponsorInquiryEmail
        : DEFAULT_ZEPHYR_2027_CONFIG.sponsorInquiryEmail,
    sponsorInquiryNote:
      typeof partial.sponsorInquiryNote === "string"
        ? partial.sponsorInquiryNote
        : DEFAULT_ZEPHYR_2027_CONFIG.sponsorInquiryNote,
  };
}

/**
 * Merges live backend events with the 2027 61-event migration catalog.
 * Live events take precedence by slug so organizers can open registrations
 * progressively without duplicating records.
 * Explicitly filters out dev/demo/smoke-test artifacts from public views.
 */
export function mergePublicEventsCatalog(
  liveEvents: EventItem[],
  { includeMigrationCatalog = true }: { includeMigrationCatalog?: boolean } = {},
): EventItem[] {
  const isCleanPublicEvent = (ev: EventItem | null | undefined) => {
    if (!ev || !ev.slug) return false;
    const clubSlug =
      typeof ev.club === "object" && ev.club?.slug
        ? String(ev.club.slug).trim().toLowerCase()
        : "";
    if (clubSlug === "t") return false;
    const nameLower = String(ev.name || "").toLowerCase();
    const slugLower = String(ev.slug || "").toLowerCase();
    if (
      slugLower.startsWith("browser-verification") ||
      nameLower.includes("browser verification") ||
      slugLower.startsWith("presentation-")
    ) {
      return false;
    }
    return true;
  };

  const cleanLive = (Array.isArray(liveEvents) ? liveEvents : []).filter(
    isCleanPublicEvent,
  );
  if (!includeMigrationCatalog) {
    return cleanLive;
  }

  const seenSlugs = new Set(cleanLive.map((ev) => ev.slug.toLowerCase()));
  const catalogAdditions = ZEPHYR_2027_MIGRATION_EVENTS.filter(
    (ev) => !seenSlugs.has(ev.slug.toLowerCase()),
  );

  return [...cleanLive, ...catalogAdditions];
}

export function mergeChapterProfiles(
  liveClubs: PublicClub[],
  chapters: ChapterProfile[],
): ChapterProfile[] {
  const map = new Map<string, ChapterProfile>();

  for (const ch of chapters) {
    if (!ch || ch.published === false) continue;
    map.set(ch.slug.toLowerCase(), ch);
  }

  for (const club of Array.isArray(liveClubs) ? liveClubs : []) {
    if (!club?.slug) continue;
    const key = club.slug.trim().toLowerCase();
    if (key === "t" || key.startsWith("presentation-")) continue;

    const existing = map.get(key);
    if (existing) {
      map.set(key, {
        ...existing,
        name: club.name || existing.name,
        shortName: club.shortName || existing.shortName,
        logoUrl: club.logoUrl || existing.logoUrl,
        description: club.description || existing.description,
        institution: club.institution || existing.institution,
        socialLinks: club.socialLinks || existing.socialLinks,
        contactName: club.contactName || existing.contactName,
        contactRole: club.contactRole || existing.contactRole,
        contactPhone: club.contactPhone || existing.contactPhone,
        contactEmail: club.contactEmail || existing.contactEmail,
        registrationRules: club.registrationRules || existing.registrationRules,
        confirmationStatus: "confirmed_2027",
      });
    } else {
      map.set(key, {
        slug: club.slug,
        shortName: club.shortName || club.name.slice(0, 14),
        name: club.name,
        category: "Computing & Security",
        description:
          club.description ||
          "Approved Zephyr chapter accepting registrations on the platform.",
        institution:
          club.institution ||
          "Thakur College of Engineering and Technology, Mumbai",
        logoUrl: club.logoUrl,
        socialLinks: club.socialLinks,
        contactName: club.contactName,
        contactRole: club.contactRole,
        contactPhone: club.contactPhone,
        contactEmail: club.contactEmail,
        registrationRules: club.registrationRules,
        published: club.published !== false,
        confirmationStatus: "confirmed_2027",
      });
    }
  }

  return Array.from(map.values());
}
