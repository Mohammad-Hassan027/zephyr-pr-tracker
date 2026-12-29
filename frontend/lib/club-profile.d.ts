import type { ChapterProfile } from "@/lib/site-content/schema";

export type ClubProfileCategory = ChapterProfile["category"];

export const CHAPTER_CATEGORIES: ClubProfileCategory[];
export const DEFAULT_INSTITUTION: string;

export type ClubProfileFormState = {
  name: string;
  shortName: string;
  logoUrl: string;
  category: ClubProfileCategory;
  institution: string;
  description: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
  registrationRules: string;
  website: string;
  instagram: string;
  linkedin: string;
  published: boolean;
};

export type ClubProfilePayload = {
  name: string;
  shortName: string;
  logoUrl: string;
  category: ClubProfileCategory;
  institution: string;
  description: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
  registrationRules: string;
  socialLinks: {
    website: string;
    instagram: string;
    linkedin: string;
  };
  published: boolean;
};

export type ClubProfileValidationResult = {
  valid: boolean;
  fieldErrors: Partial<Record<keyof ClubProfileFormState, string>>;
};

export function normalizeSafeExternalUrl(rawUrl?: string | null): string;
export function resolveChapterCategory(
  rawCategory?: string | null,
  fallback?: ClubProfileCategory,
): ClubProfileCategory;
export function mergeSocialLinks(
  primary?: { instagram?: string; linkedin?: string; website?: string } | null,
  fallback?: { instagram?: string; linkedin?: string; website?: string } | null,
): { instagram?: string; linkedin?: string; website?: string };
export function hasAnySocialLink(
  socialLinks?: { instagram?: string; linkedin?: string; website?: string } | null,
): boolean;
export function getClubMonogram(shortName?: string | null, name?: string | null): string;
export function filterClubHostedEvents<
  T extends { club?: { slug?: string } | string | null; chapters?: string[] },
>(
  events: T[],
  profile: { slug: string; shortName?: string; name?: string } | null | undefined,
): T[];
export function clubToProfileForm(
  club?: Record<string, unknown> | null,
): ClubProfileFormState;
export function validateClubProfileForm(
  form: Partial<ClubProfileFormState>,
): ClubProfileValidationResult;
export function profileFormToPayload(
  form: ClubProfileFormState,
): ClubProfilePayload;
