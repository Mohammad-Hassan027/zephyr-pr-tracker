import type { EventItem, PublicClub } from "@/lib/api/types";
import {
  mergeSocialLinks,
  normalizeSafeExternalUrl,
  resolveChapterCategory,
} from "@/lib/club-profile";
import type { FestivalTotals, SiteConfig, ChapterProfile } from "./schema";
import { DEFAULT_ZEPHYR_2027_CONFIG } from "./zephyr-2027";
import {
  preparePublicSiteConfig,
  replaceFestivalCountCopy,
} from "./festival-totals";

export { formatFestivalCount } from "./festival-totals";

export * from "./schema";
export { DEFAULT_ZEPHYR_2027_CONFIG } from "./zephyr-2027";

function cleanThemeCopy(value: string): string {
  return value
    .replace(/\s*[—-]\s*\d{4}\s+Edition\b/gi, "")
    .replace(/\s*\(Editable\)/gi, "")
    .replace(
      /\s*Organizers can update the official \d{4} theme title and visual from the Admin CMS\./gi,
      "",
    )
    .replace(
      /\s*Every field in this theme chapter is editable by TSDW organizers ahead of the \d{4} launch\./gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

function cleanContactAvailability(value: string): string {
  return value
    .replace(/\s*\([^)]*(?:pending|awaiting verification|update .*admin)[^)]*\)/gi, "")
    .replace(/^\d{4} coordinator phone awaiting verification$/i, "")
    .trim();
}

export function mergeSiteConfig(partial?: Partial<SiteConfig> | null): SiteConfig {
  if (!partial || typeof partial !== "object") {
    return DEFAULT_ZEPHYR_2027_CONFIG;
  }

  const edition = Object.fromEntries(
    Object.entries(partial.edition || {}).filter(
      ([key]) => key !== "eventCountHeadline" && key !== "chapterCountHeadline",
    ),
  ) as Partial<SiteConfig["edition"]>;
  const mergedEdition = {
    ...DEFAULT_ZEPHYR_2027_CONFIG.edition,
    ...edition,
  };
  if (/^\d{4} Schedule TBA \(Dates Pending Official Confirmation\)$/i.test(mergedEdition.datesSummary)) {
    mergedEdition.datesSummary = "Festival dates to be announced";
  }
  const theme = {
    ...DEFAULT_ZEPHYR_2027_CONFIG.theme,
    ...(partial.theme || {}),
    relatedCategories: Array.isArray(partial.theme?.relatedCategories)
      ? partial.theme.relatedCategories
      : DEFAULT_ZEPHYR_2027_CONFIG.theme.relatedCategories,
  };
  const venue = {
    ...DEFAULT_ZEPHYR_2027_CONFIG.venue,
    ...(partial.venue || {}),
  };
  if (/\(\d{4} dates TBA\)/i.test(venue.hoursNote)) {
    venue.hoursNote = "Festival desk hours will be announced closer to the event.";
  }

  return {
    edition: mergedEdition,
    hero: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.hero,
      ...(partial.hero || {}),
    },
    theme: {
      ...theme,
      name: cleanThemeCopy(theme.name),
      shortDescription: cleanThemeCopy(theme.shortDescription),
      longDescription: cleanThemeCopy(theme.longDescription),
      legacyReferenceNote: undefined,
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
    stats: (
      Array.isArray(partial.stats) && partial.stats.length > 0
        ? partial.stats
        : DEFAULT_ZEPHYR_2027_CONFIG.stats
    ).map((stat) => {
      if (stat.id === "prize-pool" && stat.confirmationStatus === "pending_2027") {
        return {
          ...stat,
          label: "Prize Pool",
          value: "To be announced",
          helper: "Prize details will be announced soon.",
        };
      }
      if (stat.id === "events-count") {
        return { ...stat, value: "", helper: "Live published events" };
      }
      if (stat.id === "chapters-count") {
        return { ...stat, value: "", helper: "Live approved chapters" };
      }
      return stat;
    }),
    institution: {
      ...DEFAULT_ZEPHYR_2027_CONFIG.institution,
      ...(partial.institution || {}),
    },
    venue,
    socialLinks:
      Array.isArray(partial.socialLinks) && partial.socialLinks.length > 0
        ? partial.socialLinks
        : DEFAULT_ZEPHYR_2027_CONFIG.socialLinks,
    chapters:
      Array.isArray(partial.chapters) && partial.chapters.length > 0
        ? partial.chapters
        : DEFAULT_ZEPHYR_2027_CONFIG.chapters,
    contacts: (
      Array.isArray(partial.contacts) && partial.contacts.length > 0
        ? partial.contacts
        : DEFAULT_ZEPHYR_2027_CONFIG.contacts
    ).map((contact) => ({
      ...contact,
      availability: cleanContactAvailability(contact.availability),
    })),
    sponsors: Array.isArray(partial.sponsors)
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

function confirmedContactName(value?: string): string | undefined {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || /\bTBA\b|to be announced/i.test(name)) return undefined;
  return name;
}

export function withFestivalTotals(
  config: SiteConfig,
  totals: FestivalTotals,
): SiteConfig {
  return preparePublicSiteConfig(config, totals) as SiteConfig;
}

export { replaceFestivalCountCopy };

/**
 * Filters live backend events to exclude dev/demo/smoke-test artifacts
 * from public views. No static fallback catalog is merged.
 */
export function filterPublicEvents(liveEvents: EventItem[]): EventItem[] {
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
      slugLower.startsWith("presentation-") ||
      clubSlug.startsWith("presentation-")
    ) {
      return false;
    }
    return true;
  };

  return (Array.isArray(liveEvents) ? liveEvents : []).filter(isCleanPublicEvent);
}

export function mergeChapterProfiles(
  liveClubs: PublicClub[],
  chapters: ChapterProfile[],
): ChapterProfile[] {
  const map = new Map<string, ChapterProfile>();

  for (const ch of chapters) {
    if (!ch || ch.published === false) continue;
    map.set(ch.slug.toLowerCase(), {
      ...ch,
      contactName: confirmedContactName(ch.contactName),
    });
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
        category: club.category
          ? resolveChapterCategory(club.category, existing.category)
          : existing.category,
        logoUrl: normalizeSafeExternalUrl(club.logoUrl) || normalizeSafeExternalUrl(existing.logoUrl) || undefined,
        description: club.description || existing.description,
        institution: club.institution || existing.institution,
        socialLinks: mergeSocialLinks(club.socialLinks, existing.socialLinks),
        contactName:
          confirmedContactName(club.contactName) ||
          confirmedContactName(existing.contactName),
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
        category: resolveChapterCategory(club.category, "Computing & Security"),
        description:
          club.description ||
          "Approved Zephyr chapter accepting registrations on the platform.",
        institution:
          club.institution ||
          "Thakur College of Engineering and Technology, Mumbai",
        logoUrl: normalizeSafeExternalUrl(club.logoUrl) || undefined,
        socialLinks: mergeSocialLinks(club.socialLinks, undefined),
        contactName: confirmedContactName(club.contactName),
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
