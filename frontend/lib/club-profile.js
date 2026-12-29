const CHAPTER_CATEGORIES = [
  "Computing & Security",
  "Robotics & Hardware",
  "Engineering & Design",
  "Business & Management",
  "Culture & Motorsport",
];

const DEFAULT_INSTITUTION =
  "Thakur College of Engineering and Technology, Mumbai";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

function resolveChapterCategory(rawCategory, fallback = "Computing & Security") {
  const trimmed = typeof rawCategory === "string" ? rawCategory.trim() : "";
  if (CHAPTER_CATEGORIES.includes(trimmed)) {
    return trimmed;
  }
  return CHAPTER_CATEGORIES.includes(fallback)
    ? fallback
    : "Computing & Security";
}

function mergeSocialLinks(primary, fallback) {
  const p = primary && typeof primary === "object" ? primary : {};
  const f = fallback && typeof fallback === "object" ? fallback : {};
  return {
    instagram:
      normalizeSafeExternalUrl(p.instagram) ||
      normalizeSafeExternalUrl(f.instagram) ||
      undefined,
    linkedin:
      normalizeSafeExternalUrl(p.linkedin) ||
      normalizeSafeExternalUrl(f.linkedin) ||
      undefined,
    website:
      normalizeSafeExternalUrl(p.website) ||
      normalizeSafeExternalUrl(f.website) ||
      undefined,
  };
}

function hasAnySocialLink(socialLinks) {
  if (!socialLinks || typeof socialLinks !== "object") return false;
  return Boolean(
    normalizeSafeExternalUrl(socialLinks.website) ||
      normalizeSafeExternalUrl(socialLinks.instagram) ||
      normalizeSafeExternalUrl(socialLinks.linkedin),
  );
}

function getClubMonogram(shortName, name) {
  const source = String(shortName || name || "ZP").trim();
  if (!source) return "ZP";
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 4).toUpperCase();
  }
  return words
    .map((word) => word[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();
}

function filterClubHostedEvents(events, profile) {
  if (!Array.isArray(events) || !profile) return [];
  const slugLower = String(profile.slug || "").trim().toLowerCase();
  const shortLower = String(profile.shortName || "").trim().toLowerCase();
  const nameLower = String(profile.name || "").trim().toLowerCase();

  return events.filter((ev) => {
    if (!ev) return false;
    const evClubSlug =
      ev.club && typeof ev.club === "object" && ev.club.slug
        ? String(ev.club.slug).trim().toLowerCase()
        : "";
    const evChapters = Array.isArray(ev.chapters)
      ? ev.chapters.map((c) => String(c || "").trim().toLowerCase())
      : [];
    return (
      (slugLower && evClubSlug === slugLower) ||
      (shortLower && evChapters.includes(shortLower)) ||
      (nameLower && evChapters.includes(nameLower))
    );
  });
}

function clubToProfileForm(club) {
  const c = club && typeof club === "object" ? club : {};
  const social = c.socialLinks && typeof c.socialLinks === "object" ? c.socialLinks : {};
  return {
    name: String(c.name || ""),
    shortName: String(c.shortName || ""),
    logoUrl: String(c.logoUrl || ""),
    category: resolveChapterCategory(c.category, "Computing & Security"),
    institution: String(c.institution || DEFAULT_INSTITUTION),
    description: String(c.description || ""),
    contactName: String(c.contactName || ""),
    contactRole: String(c.contactRole || ""),
    contactEmail: String(c.contactEmail || ""),
    contactPhone: String(c.contactPhone || ""),
    registrationRules: String(c.registrationRules || ""),
    website: String(social.website || ""),
    instagram: String(social.instagram || ""),
    linkedin: String(social.linkedin || ""),
    published: c.published !== false,
  };
}

function validateClubProfileForm(form) {
  const fieldErrors = {};
  const name = String(form?.name || "").trim();
  if (!name) {
    fieldErrors.name = "Club name is required.";
  } else if (name.length > 160) {
    fieldErrors.name = "Club name must be 160 characters or fewer.";
  }

  const shortName = String(form?.shortName || "").trim();
  if (shortName.length > 40) {
    fieldErrors.shortName = "Short code must be 40 characters or fewer.";
  }

  const description = String(form?.description || "").trim();
  if (description.length > 2000) {
    fieldErrors.description = "Description must be 2,000 characters or fewer.";
  }

  const institution = String(form?.institution || "").trim();
  if (institution.length > 200) {
    fieldErrors.institution = "Institution must be 200 characters or fewer.";
  }

  const registrationRules = String(form?.registrationRules || "").trim();
  if (registrationRules.length > 2000) {
    fieldErrors.registrationRules =
      "Participation guidelines must be 2,000 characters or fewer.";
  }

  const contactName = String(form?.contactName || "").trim();
  if (contactName.length > 120) {
    fieldErrors.contactName = "Coordinator name must be 120 characters or fewer.";
  }

  const contactRole = String(form?.contactRole || "").trim();
  if (contactRole.length > 120) {
    fieldErrors.contactRole = "Coordinator role must be 120 characters or fewer.";
  }

  const contactPhone = String(form?.contactPhone || "").trim();
  if (contactPhone.length > 40) {
    fieldErrors.contactPhone = "Contact phone must be 40 characters or fewer.";
  }

  const contactEmail = String(form?.contactEmail || "").trim();
  if (contactEmail && !EMAIL_PATTERN.test(contactEmail)) {
    fieldErrors.contactEmail = "Enter a valid contact email address.";
  }

  for (const [key, label] of [
    ["logoUrl", "Logo URL"],
    ["website", "Website URL"],
    ["instagram", "Instagram URL"],
    ["linkedin", "LinkedIn URL"],
  ]) {
    const raw = String(form?.[key] || "").trim();
    if (!raw) continue;
    if (!normalizeSafeExternalUrl(raw)) {
      fieldErrors[key] = `${label} must be a valid http:// or https:// URL.`;
    }
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}

function profileFormToPayload(form) {
  return {
    name: String(form?.name || "").trim(),
    shortName: String(form?.shortName || "").trim(),
    logoUrl: String(form?.logoUrl || "").trim(),
    category: resolveChapterCategory(form?.category, "Computing & Security"),
    institution: String(form?.institution || "").trim(),
    description: String(form?.description || "").trim(),
    contactName: String(form?.contactName || "").trim(),
    contactRole: String(form?.contactRole || "").trim(),
    contactEmail: String(form?.contactEmail || "").trim(),
    contactPhone: String(form?.contactPhone || "").trim(),
    registrationRules: String(form?.registrationRules || "").trim(),
    socialLinks: {
      website: String(form?.website || "").trim(),
      instagram: String(form?.instagram || "").trim(),
      linkedin: String(form?.linkedin || "").trim(),
    },
    published: Boolean(form?.published),
  };
}

module.exports = {
  CHAPTER_CATEGORIES,
  DEFAULT_INSTITUTION,
  normalizeSafeExternalUrl,
  resolveChapterCategory,
  mergeSocialLinks,
  hasAnySocialLink,
  getClubMonogram,
  filterClubHostedEvents,
  clubToProfileForm,
  validateClubProfileForm,
  profileFormToPayload,
};
