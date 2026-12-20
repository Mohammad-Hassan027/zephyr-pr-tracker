/**
 * Year-aware content schema and design configuration for Zephyr 2027+.
 * Allows organizers to update edition, theme, stats, homepage cards, venues,
 * chapters, contacts, and sponsors without editing UI components.
 */

export type ConfirmationStatus =
  | "confirmed_2027"
  | "pending_2027"
  | "historical_2026";

export type EditionConfig = {
  year: number;
  editionNumber: string; // e.g., "22nd"
  editionLabel: string; // e.g., "22nd Annual Edition"
  brandName: string; // "ZEPHYR"
  tagline: string;
  copyrightRange: string; // "2004–2027"
  datesSummary: string; // e.g., "2027 Dates TBA (Official Confirmation Pending)"
  registrationWindowSummary: string;
  prizePoolHeadline: string;
  eventCountLabel: string;
  chapterCountLabel: string;
  confirmationStatus: ConfirmationStatus;
};

export type FestivalTotals = {
  year: number;
  publishedEventCount: number | null;
  publishedChapterCount: number | null;
};

export type HeroConfig = {
  eyebrow: string;
  title: string;
  subtitle: string;
  logoText: string;
  logoAssetUrl: string;
  logoAlt: string;
  heroImageUrl: string;
  heroImageAlt: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
};

export type ThemeChapterConfig = {
  year: number;
  name: string;
  subtitle: string;
  shortDescription: string;
  longDescription: string;
  visualUrl: string;
  visualAlt: string;
  relatedCategories: string[];
  confirmationStatus: ConfirmationStatus;
  legacyReferenceNote?: string;
};

export type CountdownConfig = {
  enabled: boolean;
  label: string;
  targetIso: string; // empty string if TBA
  fallbackMessage: string;
  ctaLabel: string;
  ctaHref: string;
};

export type HomepageInfoCard = {
  id: string;
  indexLabel: string;
  title: string;
  description: string;
  href: string;
  ctaLabel: string;
  tag: string;
};

export type StatCardItem = {
  id: string;
  label: string;
  value: string;
  helper: string;
  confirmationStatus: ConfirmationStatus;
  visible: boolean;
};

export type InstitutionConfig = {
  name: string;
  shortName: string;
  address: string;
  cityPin: string;
  mapLink: string;
  accreditationNote: string;
  accreditationConfirmed: boolean;
  tsdwTitle: string;
  tsdwDescription: string;
};

export type AboutStoryConfig = {
  foundedYear: number;
  headline: string;
  lead: string;
  paragraphs: string[];
  confirmationStatus: ConfirmationStatus;
};

export type VenueConfig = {
  name: string;
  campus: string;
  addressLine: string;
  reportingNote: string;
  mapLink: string;
  hoursNote: string;
};

export type SocialLinkItem = {
  id: string;
  label: string;
  handle: string;
  href: string;
  visible: boolean;
};

export type ChapterProfile = {
  slug: string;
  shortName: string;
  name: string;
  category:
    | "Computing & Security"
    | "Robotics & Hardware"
    | "Engineering & Design"
    | "Business & Management"
    | "Culture & Motorsport";
  description: string;
  institution: string;
  logoUrl?: string;
  socialLinks?: {
    instagram?: string;
    linkedin?: string;
    website?: string;
  };
  contactName?: string;
  contactRole?: string;
  contactPhone?: string;
  contactEmail?: string;
  registrationRules?: string;
  published: boolean;
  confirmationStatus: ConfirmationStatus;
};

export type ContactGroupKey =
  | "technical"
  | "registration"
  | "outreach"
  | "professional_body"
  | "committee"
  | "venue_support"
  | "general";

export type ContactRecord = {
  id: string;
  group: ContactGroupKey;
  name: string;
  role: string;
  teamOrCommittee: string;
  phone: string;
  email: string;
  availability: string;
  visible: boolean;
  confirmationStatus: ConfirmationStatus;
};

export type SponsorTier =
  | "title"
  | "powered_by"
  | "associate"
  | "event_partner"
  | "past_partner";

export type SponsorRecord = {
  id: string;
  name: string;
  tier: SponsorTier;
  categoryLabel: string;
  logoUrl: string;
  logoAlt: string;
  websiteUrl: string;
  contribution: string;
  editionYear: number;
  confirmationStatus: ConfirmationStatus;
  visible: boolean;
};

export type SiteConfig = {
  edition: EditionConfig;
  hero: HeroConfig;
  theme: ThemeChapterConfig;
  countdown: CountdownConfig;
  homepageCards: HomepageInfoCard[];
  featuredEventSlugs: string[];
  registrationNotice: string;
  aboutStory: AboutStoryConfig;
  stats: StatCardItem[];
  institution: InstitutionConfig;
  venue: VenueConfig;
  socialLinks: SocialLinkItem[];
  chapters: ChapterProfile[];
  contacts: ContactRecord[];
  sponsors: SponsorRecord[];
  sponsorInquiryEmail: string;
  sponsorInquiryNote: string;
};

export const DESIGN_TOKENS = {
  background: "#FBF7F0",
  surface: "#FFFDF9",
  ink: "#111111",
  muted: "#52525B",
  accent: "#E14D2A",
  borderWidth: "2px",
  cardShadowOffset: "4px",
  cornerRadius: "0.75rem",
  contentMaxWidth: "76rem",
} as const;

export const CONFIRMATION_FIELDS_CHECKLIST: Array<{
  area: string;
  field: string;
  status: string;
}> = [
  {
    area: "Edition & Dates",
    field: "Official Zephyr 2027 festival dates & registration deadline",
    status: "Pending 2027 organizer confirmation",
  },
  {
    area: "Theme",
    field: "2027 official theme title, subtitle, and visual artwork",
    status: "Placeholder editable in Admin CMS (migrated baseline from 2026)",
  },
  {
    area: "Hero & Logos",
    field: "Official Zephyr 2027 emblem SVG/PNG & hero photography",
    status: "Using structured typographic monogram placeholder until uploaded",
  },
  {
    area: "Statistics & Prizes",
    field: "Confirmed 2027 event count, chapter count, and ₹ prize pool",
    status: "Reference baseline preserved; awaiting 2027 budget sign-off",
  },
  {
    area: "Contacts",
    field: "2027 Technical, Registration, Outreach, and chapter lead phone numbers",
    status: "Editable placeholders; verify student coordinator numbers before launch",
  },
  {
    area: "Sponsors",
    field: "Confirmed 2027 Title, Powered By, and Associate sponsors",
    status: "2026 partners separated into Past Sponsors; 2027 slots open",
  },
  {
    area: "Accreditation",
    field: "TCET accreditation & university affiliation statements",
    status: "Shown only when verified by TSDW/TCET organizers",
  },
];
