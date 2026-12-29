import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import clubProfileHelper from "../lib/club-profile.js";

const {
  CHAPTER_CATEGORIES,
  normalizeSafeExternalUrl,
  resolveChapterCategory,
  mergeSocialLinks,
  hasAnySocialLink,
  getClubMonogram,
  filterClubHostedEvents,
  clubToProfileForm,
  validateClubProfileForm,
  profileFormToPayload,
} = clubProfileHelper;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

let passed = 0;
let failed = 0;

function check(condition, label) {
  if (condition) {
    console.log(`  ✔ ${label}`);
    passed++;
  } else {
    console.error(`  ✘ ${label}`);
    failed++;
  }
}

console.log("\n=== RUNNING CLUB PROFILE TESTS ===");

console.log("\n[Test 1] Route & component files exist");
for (const rel of [
  "app/clubs/[clubSlug]/page.tsx",
  "app/clubs/[clubSlug]/loading.tsx",
  "app/clubs/[clubSlug]/error.tsx",
  "app/clubs/[clubSlug]/not-found.tsx",
  "app/admin/profile/page.tsx",
  "features/club-profile/ClubEventsSection.tsx",
  "features/club-profile/ClubProfileShareButton.tsx",
  "features/club-profile/AdminClubProfilePage.tsx",
]) {
  check(fs.existsSync(path.join(rootDir, rel)), `Exists: ${rel}`);
}

console.log("\n[Test 2] Safe URL normalization & social merging");
check(
  normalizeSafeExternalUrl("https://zephyr-tech.in/club") ===
    "https://zephyr-tech.in/club",
  "Allows https URLs",
);
check(
  normalizeSafeExternalUrl("http://example.org") === "http://example.org/",
  "Allows http URLs",
);
check(
  normalizeSafeExternalUrl("javascript:alert(1)") === "",
  "Rejects javascript: URLs",
);
check(
  normalizeSafeExternalUrl("data:image/svg+xml,<svg/>") === "",
  "Rejects data: URLs",
);
const mergedSocials = mergeSocialLinks(
  { instagram: "", linkedin: "https://linkedin.com/company/csi", website: "" },
  {
    instagram: "https://instagram.com/csi_tcet",
    website: "https://csi-tcet.org",
  },
);
check(
  mergedSocials.instagram === "https://instagram.com/csi_tcet" &&
    mergedSocials.linkedin === "https://linkedin.com/company/csi" &&
    mergedSocials.website === "https://csi-tcet.org/",
  "Empty live socialLinks do not wipe fallback CMS social links",
);
check(hasAnySocialLink(mergedSocials) === true, "Detects non-empty social links");
check(
  hasAnySocialLink({ instagram: "javascript:void(0)" }) === false,
  "Ignores unsafe social links",
);

console.log("\n[Test 3] Category resolution, monogram & hosted event matching");
check(
  resolveChapterCategory("Robotics & Hardware") === "Robotics & Hardware",
  "Keeps valid chapter category",
);
check(
  resolveChapterCategory("Unknown Category", "Engineering & Design") ===
    "Engineering & Design",
  "Falls back cleanly when category is unknown",
);
check(CHAPTER_CATEGORIES.length === 5, "Exposes all 5 chapter categories");
check(getClubMonogram("CSI", "Computer Society") === "CSI", "Monogram uses short code");
check(
  getClubMonogram("", "Eclipse Racing Club") === "ERC",
  "Monogram derives initials from multi-word name",
);
const matchedEvents = filterClubHostedEvents(
  [
    { slug: "a", club: { slug: "csi" }, chapters: [] },
    { slug: "b", club: { slug: "other" }, chapters: ["CSI"] },
    { slug: "c", club: { slug: "owasp" }, chapters: ["OWASP"] },
  ],
  { slug: "csi", shortName: "CSI", name: "Computer Society of India" },
);
check(
  matchedEvents.map((e) => e.slug).join(",") === "a,b",
  "Matches hosted events by club slug or chapter short name",
);

console.log("\n[Test 4] Form validation & payload conversion");
const validForm = clubToProfileForm({
  name: "CSI TCET",
  shortName: "CSI",
  category: "Computing & Security",
  contactEmail: "csi@zephyr-tech.in",
  logoUrl: "https://res.cloudinary.com/demo/image/upload/logo.png",
  socialLinks: {
    website: "https://csi.example.org",
    instagram: "",
    linkedin: "",
  },
  published: true,
});
check(
  validateClubProfileForm(validForm).valid === true,
  "Accepts valid club profile form",
);
const invalidResult = validateClubProfileForm({
  ...validForm,
  name: "   ",
  contactEmail: "not-an-email",
  website: "javascript:alert(1)",
  logoUrl: "ftp://example.org/logo.png",
});
check(
  invalidResult.valid === false &&
    Boolean(invalidResult.fieldErrors.name) &&
    Boolean(invalidResult.fieldErrors.contactEmail) &&
    Boolean(invalidResult.fieldErrors.website) &&
    Boolean(invalidResult.fieldErrors.logoUrl),
  "Reports field-level errors for empty name, bad email, and unsafe URLs",
);
const payload = profileFormToPayload({
  ...validForm,
  name: "  CSI TCET  ",
  shortName: "  CSI  ",
  published: false,
});
check(
  payload.name === "CSI TCET" &&
    payload.shortName === "CSI" &&
    payload.published === false &&
    payload.socialLinks.website === "https://csi.example.org",
  "Trims and shapes payload correctly",
);

console.log("\n[Test 5] Navigation links to /admin/profile");
const adminStatsSrc = fs.readFileSync(
  path.join(rootDir, "features/admin-dashboard/AdminStatsPanel.tsx"),
  "utf8",
);
const settingsModalSrc = fs.readFileSync(
  path.join(rootDir, "features/admin-dashboard/modals/ClubSettingsModal.tsx"),
  "utf8",
);
const headerSrc = fs.readFileSync(
  path.join(rootDir, "components/Header.tsx"),
  "utf8",
);
check(
  adminStatsSrc.includes('href="/admin/profile"'),
  "AdminStatsPanel links to /admin/profile",
);
check(
  settingsModalSrc.includes('href="/admin/profile"'),
  "ClubSettingsModal links to /admin/profile",
);
check(
  headerSrc.includes('href: "/admin/profile"'),
  "Header includes /admin/profile link",
);

console.log(`\n${"=".repeat(48)}`);
if (failed === 0) {
  console.log(`✅ ALL ${passed} CLUB PROFILE TESTS PASSED`);
} else {
  console.error(`❌ ${failed} TESTS FAILED, ${passed} passed`);
  process.exit(1);
}
