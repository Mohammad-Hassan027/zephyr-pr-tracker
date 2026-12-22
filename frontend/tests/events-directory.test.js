/**
 * frontend/tests/events-directory.test.js
 *
 * Automated tests for Event Discovery / Directory domain logic:
 * - Classification & format inference (explicit metadata vs inferred vs fallback)
 * - Availability states (open, limited spots, closing soon, waitlist, sold out, closed)
 * - Search across title, club name, category, and description
 * - Filter groups (Event type, Category, Format, Fee, Date)
 * - Sorting (Recommended, Soonest, Price: low to high, Most popular)
 * - Zero, single, and multiple events handling without fake data
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import directoryHelper from "../lib/events-directory.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const {
  EVENT_TYPES,
  EVENT_CATEGORIES,
  EVENT_FORMATS,
  resolveEventType,
  resolveEventCategory,
  resolveEventFormat,
  resolveEventTime,
  toDiscoveryEvent,
  createDefaultFilters,
  countActiveFilters,
  filterAndSortEvents,
  hasRegistrationPopularityData,
} = directoryHelper;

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
  console.log("\n=== RUNNING FRONTEND EVENTS DIRECTORY TESTS ===");

  const now = new Date("2026-12-10T10:00:00.000Z");

  const sampleEvents = [
    {
      _id: "ev-1",
      name: "RoboWars 2026",
      slug: "robowars-2026",
      description:
        "Build, battle, and compete in an exciting robotics challenge.",
      venue: "Main Arena",
      fee: 100,
      date: "2026-12-31T14:30:00.000Z",
      capacity: 50,
      approvedCount: 5,
      waitlistedCount: 0,
      waitlistEnabled: true,
      status: "open",
      prize: "₹5,000",
      club: { _id: "c1", name: "Apex Robotics Club", slug: "apex-robotics" },
    },
    {
      _id: "ev-2",
      name: "Cloud & AI Architecture Workshop",
      slug: "cloud-ai-workshop",
      description: "Hands-on masterclass in cloud-native engineering.",
      venue: "Zoom Webinar (Online)",
      fee: 0,
      date: "2026-12-14T00:00:00.000Z",
      capacity: 60,
      approvedCount: 57,
      waitlistedCount: 0,
      waitlistEnabled: true,
      status: "open",
      club: { _id: "c2", name: "Zephyr Tech Society", slug: "zephyr-tech" },
    },
    {
      _id: "ev-3",
      name: "Startup Pitch Summit",
      slug: "startup-pitch-summit",
      description: "Annual entrepreneurship fest and founder showcase.",
      venue: "Auditorium B",
      fee: 250,
      date: "2027-01-20T09:00:00.000Z",
      capacity: 40,
      approvedCount: 40,
      waitlistedCount: 3,
      waitlistEnabled: true,
      status: "open",
      club: { _id: "c3", name: "E-Cell Zephyr", slug: "ecell" },
    },
    {
      _id: "ev-4",
      name: "Sold Out Valorant Cup",
      slug: "valorant-cup",
      description: "Competitive esports tournament.",
      venue: "Online Discord Arena",
      fee: 50,
      date: "2026-12-12T12:00:00.000Z",
      capacity: 32,
      approvedCount: 32,
      waitlistedCount: 0,
      waitlistEnabled: false,
      status: "open",
      club: { _id: "c4", name: "Gaming Guild", slug: "gaming-guild" },
    },
    {
      _id: "ev-5",
      name: "Campus Mixer Night",
      slug: "campus-mixer",
      description: "Informal social networking evening.",
      venue: "",
      fee: 0,
      date: "2026-12-19T17:00:00.000Z",
      capacity: null,
      approvedCount: 18,
      waitlistedCount: 0,
      waitlistEnabled: true,
      status: "open",
      club: { _id: "c2", name: "Zephyr Tech Society", slug: "zephyr-tech" },
    },
  ];

  const dateOnlySentinel = new Date(2099, 0, 10, 23, 59, 59, 999).toISOString();
  check(
    resolveEventTime({ date: dateOnlySentinel }) === null,
    "Omits local end-of-day serialization sentinel from date-only events",
  );
  check(
    resolveEventTime({ date: "2099-01-10T23:59:59.999Z" }) === null,
    "Omits UTC end-of-day serialization sentinel from date-only events",
  );
  // 1. Classification, format, time & zero-fake-data behavior
  console.log("\n[Test 1] Event classification, format, time & missing fields");
  check(
    EVENT_TYPES.includes("Competition") &&
      EVENT_CATEGORIES.includes("Technology") &&
      EVENT_FORMATS.includes("Online"),
    "Exports standard filter option lists",
  );
  check(
    resolveEventType(sampleEvents[0]) === "Competition",
    "Infers Competition type for RoboWars 2026",
  );
  check(
    resolveEventType(sampleEvents[1]) === "Workshop",
    "Infers Workshop type for Cloud & AI Architecture Workshop",
  );
  check(
    resolveEventType(sampleEvents[2]) === "Fest",
    "Infers Fest type for Startup Pitch Summit",
  );
  check(
    resolveEventType(sampleEvents[4]) === "Social",
    "Infers Social type for Campus Mixer Night",
  );
  check(
    resolveEventCategory(sampleEvents[0]) === "Technology",
    "Infers Technology category for robotics event",
  );
  check(
    resolveEventCategory(sampleEvents[2]) === "Business",
    "Infers Business category for Startup Pitch Summit",
  );
  check(
    resolveEventCategory(sampleEvents[3]) === "Gaming",
    "Infers Gaming category for Valorant Cup",
  );
  check(
    resolveEventFormat(sampleEvents[0]) === "Offline",
    "Infers Offline format for physical venue Main Arena",
  );
  check(
    resolveEventFormat(sampleEvents[1]) === "Online",
    "Infers Online format for Zoom Webinar venue",
  );
  check(
    resolveEventFormat(sampleEvents[4]) === null,
    "Returns null format when venue and explicit format are missing (no fake data)",
  );
  check(
    resolveEventTime(sampleEvents[1]) === null,
    "Omits clock time for midnight-UTC date-only timestamp",
  );
  check(
    Boolean(resolveEventTime(sampleEvents[0])),
    "Formats clock time when event date includes a non-midnight time",
  );

  // 2. Discovery view-models & availability states
  console.log("\n[Test 2] Discovery view-model & availability badges");
  const discovery = sampleEvents.map((ev) => toDiscoveryEvent(ev, now));

  const robo = discovery.find((e) => e.slug === "robowars-2026");
  const workshop = discovery.find((e) => e.slug === "cloud-ai-workshop");
  const summit = discovery.find((e) => e.slug === "startup-pitch-summit");
  const valorant = discovery.find((e) => e.slug === "valorant-cup");
  const mixer = discovery.find((e) => e.slug === "campus-mixer");

  check(
    robo.availability.kind === "limited" &&
      robo.availability.label === "45 spots left" &&
      robo.prizeLabel === "₹5,000" &&
      robo.registerHref === "/register/apex-robotics?event=robowars-2026",
    "RoboWars shows '45 spots left', prize '₹5,000', and direct registerHref",
  );
  check(
    workshop.availability.kind === "closing_soon" &&
      workshop.availability.label.includes("Closing soon") &&
      workshop.isFree === true &&
      workshop.feeLabel === "Free",
    "Workshop with 3 seats left shows Closing soon and Free fee",
  );
  check(
    summit.availability.kind === "waitlist" &&
      summit.availability.label === "Waitlist open" &&
      summit.canJoinWaitlist === true &&
      summit.ctaLabel === "Join Waitlist",
    "Full event with waitlist enabled shows Waitlist open and Join Waitlist CTA",
  );
  check(
    valorant.availability.kind === "sold_out" &&
      valorant.availability.label === "Sold out" &&
      valorant.canRegister === false &&
      valorant.canJoinWaitlist === false,
    "Full event with waitlist disabled shows Sold out and disables registration",
  );
  check(
    mixer.availability.kind === "open" &&
      mixer.availability.label === "Open" &&
      mixer.prizeLabel === null &&
      mixer.venue === null,
    "Unlimited open free event shows Open and keeps missing venue/prize null",
  );

  // 3. Search & Filters
  console.log("\n[Test 3] Search and grouped filters");
  const baseFilters = createDefaultFilters();
  check(
    countActiveFilters(baseFilters) === 0,
    "Default filters report 0 active filters",
  );

  const searchByClub = filterAndSortEvents(
    discovery,
    { ...baseFilters, query: "Apex Robotics" },
    "recommended",
    now,
  );
  check(
    searchByClub.length === 1 && searchByClub[0].slug === "robowars-2026",
    "Search matches club name",
  );

  const searchByCategory = filterAndSortEvents(
    discovery,
    { ...baseFilters, query: "Gaming" },
    "recommended",
    now,
  );
  check(
    searchByCategory.length === 1 &&
      searchByCategory[0].slug === "valorant-cup",
    "Search matches category",
  );

  const searchByDescription = filterAndSortEvents(
    discovery,
    { ...baseFilters, query: "masterclass" },
    "recommended",
    now,
  );
  check(
    searchByDescription.length === 1 &&
      searchByDescription[0].slug === "cloud-ai-workshop",
    "Search matches event description",
  );

  const freeOnline = filterAndSortEvents(
    discovery,
    {
      ...baseFilters,
      formats: ["Online"],
      fee: "free",
    },
    "recommended",
    now,
  );
  check(
    freeOnline.length === 1 && freeOnline[0].slug === "cloud-ai-workshop",
    "Combines Online format + Free fee filter accurately",
  );

  const thisWeek = filterAndSortEvents(
    discovery,
    { ...baseFilters, dateRange: "this_week" },
    "soonest",
    now,
  );
  check(
    thisWeek.length === 2 &&
      thisWeek[0].slug === "valorant-cup" &&
      thisWeek[1].slug === "cloud-ai-workshop",
    "This week filter returns only events within 7 days sorted soonest",
  );

  const thisMonth = filterAndSortEvents(
    discovery,
    { ...baseFilters, dateRange: "this_month" },
    "soonest",
    now,
  );
  check(
    thisMonth.length === 4 &&
      !thisMonth.some((e) => e.slug === "startup-pitch-summit"),
    "This month filter excludes January event when now is December",
  );

  check(
    countActiveFilters({
      ...baseFilters,
      eventTypes: ["Competition"],
      formats: ["Offline"],
      fee: "paid",
      dateRange: "this_week",
    }) === 4,
    "countActiveFilters counts multi-select and single-select filters",
  );

  // 4. Sorting options
  console.log("\n[Test 4] Sorting options");
  const byPrice = filterAndSortEvents(discovery, baseFilters, "price_asc", now);
  check(
    byPrice[0].feeAmount === 0 && byPrice[byPrice.length - 1].feeAmount === 250,
    "Price: low to high puts Free events first and ₹250 last",
  );

  const byPopular = filterAndSortEvents(
    discovery,
    baseFilters,
    "most_popular",
    now,
  );
  check(
    byPopular[0].slug === "cloud-ai-workshop" &&
      byPopular[1].slug === "startup-pitch-summit",
    "Most popular sorts by approvedCount + waitlistedCount descending",
  );

  const byRecommended = filterAndSortEvents(
    discovery,
    baseFilters,
    "recommended",
    now,
  );
  check(
    byRecommended[byRecommended.length - 1].slug === "valorant-cup",
    "Recommended places sold-out/non-registerable events after open/waitlist events",
  );

  check(
    hasRegistrationPopularityData(sampleEvents) === true &&
      hasRegistrationPopularityData([
        { _id: "x", name: "No counts", slug: "x", capacity: null },
      ]) === false,
    "hasRegistrationPopularityData accurately detects presence of registration counts",
  );

  // 5. Edge cases: 0 events and 1 event
  console.log("\n[Test 5] Zero and single-event states");
  const zeroRes = filterAndSortEvents([], baseFilters, "recommended", now);
  check(zeroRes.length === 0, "Handles zero events cleanly");

  const oneRes = filterAndSortEvents([robo], baseFilters, "recommended", now);
  check(
    oneRes.length === 1 && oneRes[0].name === "RoboWars 2026",
    "Handles single event cleanly",
  );

  // 6. Static wiring checks for /events, Header, EventDetails, and revalidation
  console.log("\n[Test 6] Static route & component wiring");
  const rootPageSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/page.tsx"),
    "utf-8",
  );
  const eventsPageSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/events/page.tsx"),
    "utf-8",
  );
  const headerSrc = fs.readFileSync(
    path.resolve(__dirname, "../components/Header.tsx"),
    "utf-8",
  );
  const directorySrc = fs.readFileSync(
    path.resolve(__dirname, "../features/events-directory/EventsDirectory.tsx"),
    "utf-8",
  );
  const detailViewSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/events/[slug]/EventDetailView.tsx"),
    "utf-8",
  );
  const revalSrc = fs.readFileSync(
    path.resolve(__dirname, "../lib/cache-revalidation.ts"),
    "utf-8",
  );

  check(
    rootPageSrc.includes("ZEPHYR") ||
      rootPageSrc.includes("HomePage") ||
      rootPageSrc.includes("Explore Events") ||
      rootPageSrc.includes("config.hero.title"),
    "Root page renders the official Zephyr homepage experience",
  );
  check(
    eventsPageSrc.includes("PUBLIC_CATALOG_TAG") &&
      eventsPageSrc.includes("EventsDirectory"),
    "/events page tags public catalog and renders EventsDirectory",
  );
  check(
    headerSrc.includes('href: "/events"') &&
      headerSrc.includes('href: "/clubs"') &&
      headerSrc.includes('href: "/about"') &&
      headerSrc.includes('href: "/contact"') &&
      headerSrc.includes('href: "/sponsors"') &&
      headerSrc.includes('href: "/my-registrations"') &&
      headerSrc.includes("Club Sign In"),
    "Header exposes Home, About, Events, Clubs, Sponsors, Contact, My Registrations, and Club Sign In navigation",
  );
  check(
    directorySrc.includes("Events Directory") &&
      directorySrc.includes("EventFilters") &&
      directorySrc.includes("MobileFilterSheet") &&
      directorySrc.includes("EventSort"),
    "EventsDirectory wires intro, sidebar filters, mobile filter sheet, and sorting",
  );
  check(
    detailViewSrc.includes('href="/events"') &&
      detailViewSrc.includes("Back to Events") &&
      detailViewSrc.includes("About this event") &&
      detailViewSrc.includes("Hosted by"),
    "EventDetailView links back to /events and includes structured detail sections",
  );
  check(
    revalSrc.includes('revalidatePath("/events")'),
    "cache-revalidation.ts revalidates /events on mutations",
  );

  console.log(`\n${"=".repeat(56)}`);
  if (failed === 0) {
    console.log(`✅ ALL ${passed} EVENTS DIRECTORY TESTS PASSED`);
  } else {
    console.error(`❌ ${failed} TESTS FAILED, ${passed} passed`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Events Directory Test Runner Exception:", err);
  process.exit(1);
});
