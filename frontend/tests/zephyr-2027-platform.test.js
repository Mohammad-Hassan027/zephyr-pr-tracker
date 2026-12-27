import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import directoryHelper from "../lib/events-directory.js";

const {
  EVENT_FORMATS,
  createDefaultFilters,
  filterAndSortEvents,
  getEventChapterOptions,
  toDiscoveryEvent,
} = directoryHelper;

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

async function runTests() {
  console.log("\n=== RUNNING ZEPHYR 2027 PLATFORM & MIGRATION TESTS ===");

  // 1. Required routes exist in App Router
  console.log("\n[Test 1] Required public and organizer routes exist");
  const requiredRoutes = [
    "app/page.tsx",
    "app/about/page.tsx",
    "app/events/page.tsx",
    "app/events/[slug]/page.tsx",
    "app/clubs/page.tsx",
    "app/clubs/[clubSlug]/page.tsx",
    "app/contact/page.tsx",
    "app/sponsors/page.tsx",
    "app/register/[clubSlug]/page.tsx",
    "app/my-registrations/page.tsx",
    "app/my-status/page.tsx",
    "app/admin/page.tsx",
    "app/api/site-config/route.ts",
    "app/api/site-config/admin/route.ts",
    "app/api/site-config/publish/route.ts",
  ];
  for (const rel of requiredRoutes) {
    check(
      fs.existsSync(path.join(rootDir, rel)),
      `Route/API handler exists: ${rel}`,
    );
  }

  // 2. No frontend static fallback catalog & live chapter filters
  console.log("\n[Test 2] No static event fallback catalog & dynamic chapter filters");
  const catalogFilePath = path.join(rootDir, "lib/site-content/zephyr-2027-catalog.ts");
  check(
    !fs.existsSync(catalogFilePath),
    "Frontend static fallback catalog (zephyr-2027-catalog.ts) is removed",
  );
  const siteContentIndexSrc = fs.readFileSync(
    path.join(rootDir, "lib/site-content/index.ts"),
    "utf8",
  );
  check(
    !siteContentIndexSrc.includes("ZEPHYR_2027_MIGRATION_EVENTS") &&
      !siteContentIndexSrc.includes("mergePublicEventsCatalog") &&
      siteContentIndexSrc.includes("filterPublicEvents"),
    "site-content/index.ts exposes filterPublicEvents without static catalog fallback",
  );
  const dynamicChapterOptions = getEventChapterOptions([
    { chapters: ["CSI", "ACM"] },
    { chapters: ["CSI", "OWASP"] },
  ]);
  check(
    dynamicChapterOptions.join(",") === "ACM,CSI,OWASP",
    "Event chapter filters are derived, unique, and alphabetized from live events",
  );
  check(
    EVENT_FORMATS.includes("Hybrid"),
    "Events directory supports Hybrid delivery format",
  );

  // 3. Year-aware config & current partner defaults
  console.log("\n[Test 3] 2027 SiteConfig schema & non-stale defaults");
  const configSrc = fs.readFileSync(
    path.join(rootDir, "lib/site-content/zephyr-2027.ts"),
    "utf8",
  );
  const sponsorSeed = JSON.parse(
    fs.readFileSync(
      path.join(rootDir, "../backend/data/zephyr-2027-seed-data.json"),
      "utf8",
    ),
  ).siteConfig.sponsors;
  check(
    configSrc.includes("year: 2027") &&
      configSrc.includes('editionNumber: "22nd"') &&
      configSrc.includes('copyrightRange: "2004–2027"'),
    "Edition config defaults to 2027 (22nd edition, 2004–2027)",
  );
  check(
    configSrc.includes("sponsors: [],") &&
      configSrc.includes('sponsorInquiryEmail: "",') &&
      sponsorSeed.length === 10 &&
      sponsorSeed.every(
        (sponsor) =>
          sponsor.tier === "partner" &&
          sponsor.editionYear === 2027 &&
          sponsor.confirmationStatus === "confirmed_2027" &&
          !sponsor.categoryLabel.includes("2026 Reference"),
      ),
    "Sponsor records come from the current backend seed, not frontend defaults",
  );
  check(
    configSrc.includes("Thakur College of Engineering & Technology") &&
      configSrc.includes("Kandivali East, Mumbai 400101"),
    "TCET campus and venue information preserved",
  );

  // 4. Chapter & Status filtering in events-directory.js
  console.log("\n[Test 4] Chapter, Hybrid format & registration status filtering");
  const mockEvents = [
    toDiscoveryEvent({
      _id: "1",
      name: "Zephyr CTF",
      slug: "owasp-ctf",
      format: "Hybrid",
      chapters: ["OWASP"],
      status: "open",
      date: "2027-03-01T10:00:00.000Z",
      capacity: 100,
      approvedCount: 10,
      club: { name: "OWASP – TCET", slug: "owasp" },
    }),
    toDiscoveryEvent({
      _id: "2",
      name: "RoboWars",
      slug: "trs-robowars",
      format: "Offline",
      chapters: ["The Robotics Society"],
      status: "draft",
      date: null,
      capacity: 40,
      approvedCount: 0,
      club: { name: "The Robotics Society", slug: "trs" },
    }),
    toDiscoveryEvent({
      _id: "3",
      name: "Zephyr Opening Soon",
      slug: "zephyr-opening-soon",
      format: "Online",
      chapters: ["Zephyr Core"],
      status: "open",
      date: "2027-04-01T10:00:00.000Z",
      registrationOpensAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      capacity: 100,
      approvedCount: 0,
      club: { name: "Zephyr Core", slug: "zephyr-core" },
    }),
  ];

  const owaspFiltered = filterAndSortEvents(mockEvents, {
    ...createDefaultFilters(),
    chapters: ["OWASP"],
  });
  check(
    owaspFiltered.length === 1 && owaspFiltered[0].slug === "owasp-ctf",
    "Filters accurately by chapter chip (OWASP)",
  );

  const hybridFiltered = filterAndSortEvents(mockEvents, {
    ...createDefaultFilters(),
    formats: ["Hybrid"],
  });
  check(
    hybridFiltered.length === 1 && hybridFiltered[0].slug === "owasp-ctf",
    "Filters accurately by Hybrid format",
  );

  const openingSoonFiltered = filterAndSortEvents(mockEvents, {
    ...createDefaultFilters(),
    statuses: ["opening_soon"],
  });
  check(
    openingSoonFiltered.some((ev) => ev.slug === "zephyr-opening-soon") &&
      openingSoonFiltered.some((ev) => ev.slug === "trs-robowars"),
    "Filters accurately by opening_soon status for future-open and TBA events",
  );

  // 5. Role-based access boundary for Festival CMS
  console.log("\n[Test 5] Festival CMS restricted to Platform Super Admin");
  const adminTabBarSrc = fs.readFileSync(
    path.join(rootDir, "features/admin-dashboard/AdminTabBar.tsx"),
    "utf8",
  );
  const adminDashSrc = fs.readFileSync(
    path.join(rootDir, "features/admin-dashboard/AdminDashboardPage.tsx"),
    "utf8",
  );
  const platformClubsSrc = fs.readFileSync(
    path.join(rootDir, "app/platform/clubs/page.tsx"),
    "utf8",
  );
  const siteConfigAdminBffSrc = fs.readFileSync(
    path.join(rootDir, "app/api/site-config/admin/route.ts"),
    "utf8",
  );
  const siteConfigPublishBffSrc = fs.readFileSync(
    path.join(rootDir, "app/api/site-config/publish/route.ts"),
    "utf8",
  );
  const backendSiteConfigSrc = fs.readFileSync(
    path.join(rootDir, "../backend/routes/site-config.js"),
    "utf8",
  );

  check(
    !adminTabBarSrc.includes("Festival CMS") &&
      !adminDashSrc.includes("AdminContentPanel") &&
      !adminDashSrc.includes("FestivalContentPanel"),
    "Club admin dashboard (/admin) does NOT expose site-wide Festival CMS",
  );
  check(
    platformClubsSrc.includes("FestivalContentPanel") &&
      platformClubsSrc.includes("Festival CMS"),
    "Platform Super Admin console (/platform/clubs) mounts Festival CMS",
  );
  check(
    siteConfigAdminBffSrc.includes("platform_admin_session") &&
      !siteConfigAdminBffSrc.includes("ADMIN_SESSION_COOKIE") &&
      siteConfigPublishBffSrc.includes("platform_admin_session") &&
      !siteConfigPublishBffSrc.includes("ADMIN_SESSION_COOKIE"),
    "SiteConfig BFF handlers enforce platform_admin_session only",
  );
  check(
    backendSiteConfigSrc.includes("requirePlatformAdmin") &&
      !backendSiteConfigSrc.includes("requireOrganizerOrPlatformAdmin"),
    "Backend /api/site-config mutations enforce requirePlatformAdmin",
  );

  // 6. Seed data parity between frontend & backend
  console.log("\n[Test 6] Backend seed dataset parity");
  const seedJson = JSON.parse(
    fs.readFileSync(
      path.join(rootDir, "../backend/data/zephyr-2027-seed-data.json"),
      "utf8",
    ),
  );
  check(
    Array.isArray(seedJson?.siteConfig?.chapters) &&
      seedJson.siteConfig.chapters.length === 16,
    `Backend seed JSON includes all 16 chapters (found ${seedJson?.siteConfig?.chapters?.length})`,
  );
  check(
    Array.isArray(seedJson?.events) && seedJson.events.length >= 60,
    `Backend seed JSON defines >= 60 events (found ${seedJson?.events?.length})`,
  );

  console.log(`\n${"=".repeat(56)}`);
  if (failed === 0) {
    console.log(`✅ ALL ${passed} ZEPHYR 2027 PLATFORM TESTS PASSED`);
  } else {
    console.error(`❌ ${failed} TESTS FAILED, ${passed} passed`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test runner error:", err);
  process.exit(1);
});
