/**
 * seed-zephyr-2027.js
 *
 * Idempotent, non-destructive seeder for the official Zephyr 2027 dataset:
 *   1. All 16 participating TCET student chapters & festival committees (Club)
 *   2. All 72 Zephyr 2027 events linked to their host chapters (Event)
 *   3. Initial year-aware Zephyr 2027 SiteConfig document (SiteConfig)
 *
 * Safety guarantees:
 * - Deterministic lookup keys (`slug` for clubs, `{ club, slug }` for events, `key: "zephyr-active"` for SiteConfig).
 * - Preflight validation rejects malformed, duplicate, or inconsistently linked datasets before any write.
 * - Non-destructive: never deletes existing data and never overwrites organizer-modified
 *   club passwords, event statuses, dates, capacities, or live SiteConfig edits.
 * - Credential safe: never prints passwords or secrets to stdout. Outside development,
 *   ZEPHYR_CHAPTER_SEED_PASSWORD must be supplied explicitly.
 *
 * Usage:
 *   node scripts/seed-zephyr-2027.js
 *   node scripts/seed-zephyr-2027.js --validate-only
 *   node scripts/seed-zephyr-2027.js --dry-run
 *   npm run seed:2027
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

import Club from "../models/Club.js";
import Event from "../models/Event.js";
import SiteConfig from "../models/SiteConfig.js";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_DATA_PATH = path.join(__dirname, "..", "data", "zephyr-2027-seed-data.json");

function loadSeedData() {
  const raw = fs.readFileSync(SEED_DATA_PATH, "utf-8");
  return JSON.parse(raw);
}

const CHAPTER_CATEGORIES = [
  "Computing & Security",
  "Robotics & Hardware",
  "Engineering & Design",
  "Business & Management",
  "Culture & Motorsport",
];
const EVENT_TYPES = ["Competition", "Workshop", "Fest", "Social", "Other"];
const EVENT_CATEGORIES = [
  "Technology",
  "Sports",
  "Gaming",
  "Culture",
  "Business",
  "Creative",
  "Other",
];
const EVENT_FORMATS = ["Online", "Offline", "Hybrid"];
const EVENT_STATUSES = ["draft", "open", "closed", "completed"];
const CONFIRMATION_STATUSES = [
  "confirmed_2027",
  "pending_2027",
  "historical_2026",
];
const SOCIAL_LINK_KEYS = ["instagram", "linkedin", "website"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeSlug(value) {
  return String(value || "").trim().toLowerCase();
}

function validateOptionalHttpUrl(value, label, problems) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      problems.push(`${label} must use http:// or https://`);
    }
  } catch {
    problems.push(`${label} '${trimmed}' is not a valid URL`);
  }
}

function parseOptionalIsoDate(value, label, problems) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    problems.push(`${label} '${value}' is not a valid ISO date`);
    return null;
  }
  return parsed;
}

function parseOptionalDateSilent(value) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function parseCliArgs(argv = process.argv.slice(2)) {
  const args = new Set(argv);
  return {
    dryRun: args.has("--dry-run"),
    validateOnly: args.has("--validate-only"),
  };
}

/**
 * Validates the seed dataset before any database write. Aggregates every
 * problem into one error so a corrupt file fails fast and loudly.
 *
 * @param {{ siteConfig?: Object, events?: Array }} data
 * @returns {{ chapterCount: number, eventCount: number }}
 */
export function validateSeedDataset(data) {
  const problems = [];
  const siteConfig = data?.siteConfig;
  const events = data?.events;

  if (!siteConfig || typeof siteConfig !== "object") {
    problems.push("siteConfig must be an object");
  }
  if (!Array.isArray(siteConfig?.chapters) || siteConfig.chapters.length === 0) {
    problems.push("siteConfig.chapters must be a non-empty array");
  }
  if (!Array.isArray(events) || events.length === 0) {
    problems.push("events must be a non-empty array");
  }
  if (problems.length > 0) {
    throw new Error(
      `Invalid Zephyr 2027 seed dataset:\n - ${problems.join("\n - ")}`,
    );
  }

  const chapterSlugs = new Set();
  const chapterEmails = new Set();

  siteConfig.chapters.forEach((chapter, index) => {
    const label = `chapters[${index}]`;
    const slug = normalizeSlug(chapter?.slug);
    if (!slug) {
      problems.push(`${label}.slug is required`);
    } else if (chapterSlugs.has(slug)) {
      problems.push(`duplicate chapter slug '${slug}'`);
    } else {
      chapterSlugs.add(slug);
    }

    if (!String(chapter?.name || "").trim()) {
      problems.push(`${label}.name is required`);
    }

    if (
      chapter?.category !== undefined &&
      chapter.category !== "" &&
      !CHAPTER_CATEGORIES.includes(chapter.category)
    ) {
      problems.push(`${label}.category '${chapter.category}' is invalid`);
    }

    validateOptionalHttpUrl(chapter?.logoUrl, `${label}.logoUrl`, problems);
    if (chapter?.socialLinks !== undefined) {
      if (!chapter.socialLinks || typeof chapter.socialLinks !== "object") {
        problems.push(`${label}.socialLinks must be an object`);
      } else {
        for (const key of SOCIAL_LINK_KEYS) {
          validateOptionalHttpUrl(
            chapter.socialLinks[key],
            `${label}.socialLinks.${key}`,
            problems,
          );
        }
      }
    }

    if (
      chapter?.confirmationStatus !== undefined &&
      !CONFIRMATION_STATUSES.includes(chapter.confirmationStatus)
    ) {
      problems.push(
        `${label}.confirmationStatus '${chapter.confirmationStatus}' is invalid`,
      );
    }

    const email = String(chapter?.contactEmail || "")
      .trim()
      .toLowerCase();
    if (email) {
      if (!EMAIL_PATTERN.test(email)) {
        problems.push(`${label}.contactEmail '${email}' is invalid`);
      } else if (chapterEmails.has(email)) {
        problems.push(`duplicate chapter contactEmail '${email}'`);
      } else {
        chapterEmails.add(email);
      }
    }
  });

  const eventKeys = new Set();
  const eventSlugs = new Set();
  events.forEach((event, index) => {
    const slug = normalizeSlug(event?.slug);
    const hostSlug = normalizeSlug(event?.club?.slug);
    const label = `events[${index}]${slug ? ` (${slug})` : ""}`;

    if (!slug) {
      problems.push(`${label}.slug is required`);
    } else {
      eventSlugs.add(slug);
    }
    if (!String(event?.name || "").trim()) {
      problems.push(`${label}.name is required`);
    }

    if (!hostSlug) {
      problems.push(`${label}.club.slug is required`);
    } else if (!chapterSlugs.has(hostSlug)) {
      problems.push(`${label} references unknown host club '${hostSlug}'`);
    }

    if (slug && hostSlug) {
      const key = `${hostSlug}/${slug}`;
      if (eventKeys.has(key)) {
        problems.push(`duplicate event '${key}'`);
      } else {
        eventKeys.add(key);
      }
    }

    if (
      event?.eventType !== undefined &&
      !EVENT_TYPES.includes(event.eventType)
    ) {
      problems.push(`${label}.eventType '${event.eventType}' is invalid`);
    }
    if (
      event?.category !== undefined &&
      !EVENT_CATEGORIES.includes(event.category)
    ) {
      problems.push(`${label}.category '${event.category}' is invalid`);
    }
    if (
      event?.format !== undefined &&
      !EVENT_FORMATS.includes(event.format)
    ) {
      problems.push(`${label}.format '${event.format}' is invalid`);
    }
    if (
      event?.status !== undefined &&
      !EVENT_STATUSES.includes(event.status)
    ) {
      problems.push(`${label}.status '${event.status}' is invalid`);
    }
    if (
      event?.fee !== undefined &&
      (!Number.isFinite(Number(event.fee)) || Number(event.fee) < 0)
    ) {
      problems.push(`${label}.fee must be a non-negative number`);
    }
    if (
      event?.capacity !== undefined &&
      event.capacity !== null &&
      (!Number.isInteger(Number(event.capacity)) ||
        Number(event.capacity) < 0)
    ) {
      problems.push(
        `${label}.capacity must be a non-negative integer or null`,
      );
    }
    if (
      event?.chapters !== undefined &&
      !Array.isArray(event.chapters)
    ) {
      problems.push(`${label}.chapters must be an array`);
    }
    if (
      event?.confirmationStatus !== undefined &&
      !CONFIRMATION_STATUSES.includes(event.confirmationStatus)
    ) {
      problems.push(
        `${label}.confirmationStatus '${event.confirmationStatus}' is invalid`,
      );
    }

    validateOptionalHttpUrl(event?.bannerUrl, `${label}.bannerUrl`, problems);
    validateOptionalHttpUrl(event?.mapLink, `${label}.mapLink`, problems);
    validateOptionalHttpUrl(event?.rulesUrl, `${label}.rulesUrl`, problems);

    const parsedDate = parseOptionalIsoDate(event?.date, `${label}.date`, problems);
    const parsedOpensAt = parseOptionalIsoDate(
      event?.registrationOpensAt,
      `${label}.registrationOpensAt`,
      problems,
    );
    const parsedDeadline = parseOptionalIsoDate(
      event?.registrationDeadline,
      `${label}.registrationDeadline`,
      problems,
    );
    if (parsedOpensAt && parsedDeadline && parsedOpensAt > parsedDeadline) {
      problems.push(
        `${label}.registrationOpensAt must be on or before registrationDeadline`,
      );
    }
    if (parsedDeadline && parsedDate && parsedDeadline > parsedDate) {
      problems.push(
        `${label}.registrationDeadline must be on or before event date`,
      );
    }
    if (parsedOpensAt && parsedDate && parsedOpensAt > parsedDate) {
      problems.push(
        `${label}.registrationOpensAt must be on or before event date`,
      );
    }
  });

  if (Array.isArray(siteConfig.featuredEventSlugs)) {
    for (const featuredSlug of siteConfig.featuredEventSlugs) {
      const normalized = normalizeSlug(featuredSlug);
      if (normalized && !eventSlugs.has(normalized)) {
        problems.push(
          `siteConfig.featuredEventSlugs references unknown event '${normalized}'`,
        );
      }
    }
  }

  if (Array.isArray(siteConfig.sponsors)) {
    siteConfig.sponsors.forEach((sponsor, index) => {
      const label = `siteConfig.sponsors[${index}]`;
      validateOptionalHttpUrl(sponsor?.logoUrl, `${label}.logoUrl`, problems);
      validateOptionalHttpUrl(
        sponsor?.websiteUrl,
        `${label}.websiteUrl`,
        problems,
      );
    });
  }

  if (Array.isArray(siteConfig.contacts)) {
    siteConfig.contacts.forEach((contact, index) => {
      const email = String(contact?.email || "").trim().toLowerCase();
      if (email && !EMAIL_PATTERN.test(email)) {
        problems.push(
          `siteConfig.contacts[${index}].email '${email}' is invalid`,
        );
      }
    });
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid Zephyr 2027 seed dataset:\n - ${problems.join("\n - ")}`,
    );
  }

  return { chapterCount: chapterSlugs.size, eventCount: events.length };
}

function resolveChapterSeedPassword() {
  const configured = String(
    process.env.ZEPHYR_CHAPTER_SEED_PASSWORD || "",
  ).trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "development") {
    return "ZephyrChapter2027!";
  }
  throw new Error(
    "ZEPHYR_CHAPTER_SEED_PASSWORD is required outside development.",
  );
}

export async function seedZephyr2027({
  disconnectOnComplete = true,
  silent = false,
  dryRun = false,
  dataset = null,
} = {}) {
  const log = (...args) => {
    if (!silent) console.log(...args);
  };

  // Validate the dataset and credentials before touching the database.
  const { siteConfig, events } = dataset || loadSeedData();
  validateSeedDataset({ siteConfig, events });
  const chapterSeedPassword = dryRun ? null : resolveChapterSeedPassword();

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri && mongoose.connection.readyState === 0) {
    throw new Error("MONGO_URI environment variable is required to seed MongoDB.");
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(mongoUri);
    log("✔ Connected to MongoDB");
  }

  const chapters = Array.isArray(siteConfig?.chapters) ? siteConfig.chapters : [];
  let cachedPasswordHash = null;
  const getPasswordHash = async () => {
    if (!cachedPasswordHash) {
      cachedPasswordHash = await bcrypt.hash(chapterSeedPassword, 10);
    }
    return cachedPasswordHash;
  };

  const stats = {
    dryRun,
    clubs: { created: 0, updated: 0, skipped: 0 },
    events: { created: 0, updated: 0, skipped: 0 },
    siteConfig: { created: 0, updated: 0, preserved: 0 },
  };

  // 1. Seed / Backfill configured chapters into Club collection
  const clubMap = new Map();
  const claimedClubIds = new Set();
  for (const chapter of chapters) {
    const slug = String(chapter.slug || "").trim().toLowerCase();
    if (!slug) continue;

    const fallbackEmail = `${slug}@zephyr-tech.in`;
    const email = String(chapter.contactEmail || fallbackEmail)
      .trim()
      .toLowerCase();

    // Slug first: a stray club sharing the chapter email must never shadow the
    // canonical slug match (MongoDB $or order is not deterministic).
    let club = await Club.findOne({ slug });
    let matchedByEmail = false;
    if (!club && email) {
      club = await Club.findOne({ email });
      matchedByEmail = Boolean(club);
    }

    if (club) {
      const clubId = String(club._id);
      if (claimedClubIds.has(clubId)) {
        throw new Error(
          `Chapter '${slug}' resolved to a club already claimed by another chapter ('${club.slug}'). Check the chapter slugs/emails in the seed data.`,
        );
      }
      claimedClubIds.add(clubId);
      if (matchedByEmail && club.slug !== slug) {
        log(
          `  ⚠ Chapter '${slug}' matched existing club '${club.slug}' by email (slug mismatch preserved).`,
        );
      }
    }

    if (!club) {
      const newClubDoc = {
        name: chapter.name,
        slug,
        email,
        status: "approved",
        shortName: chapter.shortName || "",
        logoUrl: String(chapter.logoUrl || "").trim(),
        description: chapter.description || "",
        category: chapter.category || "",
        institution:
          chapter.institution ||
          "Thakur College of Engineering and Technology, Mumbai",
        socialLinks: {
          instagram: String(chapter.socialLinks?.instagram || "").trim(),
          linkedin: String(chapter.socialLinks?.linkedin || "").trim(),
          website: String(chapter.socialLinks?.website || "").trim(),
        },
        contactName: chapter.contactName || "",
        contactRole: chapter.contactRole || "",
        contactPhone: String(chapter.contactPhone || "").trim(),
        contactEmail: chapter.contactEmail || email,
        registrationRules: chapter.registrationRules || "",
        published: chapter.published !== false,
      };
      if (dryRun) {
        club = { _id: null, slug, ...newClubDoc };
      } else {
        club = await Club.create({
          ...newClubDoc,
          passwordHash: await getPasswordHash(),
        });
      }
      stats.clubs.created++;
    } else {
      let dirty = false;
      const backfill = (field, value) => {
        const normalized = typeof value === "string" ? value.trim() : value;
        if ((!club[field] || String(club[field]).trim() === "") && normalized) {
          club[field] = normalized;
          dirty = true;
        }
      };
      backfill("shortName", chapter.shortName);
      backfill("logoUrl", chapter.logoUrl);
      backfill("description", chapter.description);
      backfill("category", chapter.category);
      backfill("institution", chapter.institution);
      backfill("contactName", chapter.contactName);
      backfill("contactRole", chapter.contactRole);
      backfill("contactPhone", chapter.contactPhone);
      backfill("contactEmail", chapter.contactEmail || email);
      backfill("registrationRules", chapter.registrationRules);
      if (chapter.socialLinks && typeof chapter.socialLinks === "object") {
        const existingSocials = club.socialLinks || {};
        for (const key of SOCIAL_LINK_KEYS) {
          const nextValue = String(chapter.socialLinks[key] || "").trim();
          const currentValue = String(existingSocials[key] || "").trim();
          if (!currentValue && nextValue) {
            if (!club.socialLinks) club.socialLinks = {};
            club.socialLinks[key] = nextValue;
            dirty = true;
          }
        }
      }
      if (dirty) {
        if (!dryRun) {
          await club.save();
        }
        stats.clubs.updated++;
      } else {
        stats.clubs.skipped++;
      }
    }

    clubMap.set(slug, club);
  }

  // 2. Seed / Backfill 2027 Events linked to their host Club
  for (const evSpec of Array.isArray(events) ? events : []) {
    const hostClubSlug = String(evSpec?.club?.slug || "")
      .trim()
      .toLowerCase();
    const hostClub = clubMap.get(hostClubSlug);
    if (!hostClub) {
      throw new Error(
        `Event '${evSpec?.slug || "<unknown>"}' references unknown host club '${hostClubSlug || "<missing>"}'.`,
      );
    }

    const eventSlug = String(evSpec.slug || "").trim().toLowerCase();
    if (!eventSlug) continue;

    let event = hostClub._id
      ? await Event.findOne({ club: hostClub._id, slug: eventSlug })
      : null;
    const specDate = parseOptionalDateSilent(evSpec.date);
    const specOpensAt = parseOptionalDateSilent(evSpec.registrationOpensAt);
    const specDeadline = parseOptionalDateSilent(evSpec.registrationDeadline);

    if (!event) {
      if (!dryRun) {
        await Event.create({
          name: evSpec.name,
          shortTitle: evSpec.shortTitle || evSpec.name,
          slug: eventSlug,
          description: evSpec.description || "",
          venue: evSpec.venue || "",
          mapLink: String(evSpec.mapLink || "").trim(),
          fee: Number(evSpec.fee || 0),
          date: specDate,
          registrationOpensAt: specOpensAt,
          registrationDeadline: specDeadline,
          eventType: evSpec.eventType || "Competition",
          category: evSpec.category || "Technology",
          format: evSpec.format || "Offline",
          chapters: Array.isArray(evSpec.chapters) ? evSpec.chapters : [],
          prize: evSpec.prize || "",
          teamSize: evSpec.teamSize || "",
          eligibility: evSpec.eligibility || "",
          requiredMaterials: evSpec.requiredMaterials || "",
          rulesUrl: String(evSpec.rulesUrl || "").trim(),
          bannerUrl: String(evSpec.bannerUrl || "").trim(),
          bannerAlt: String(evSpec.bannerAlt || "").trim(),
          expectations: evSpec.expectations || "",
          rules: evSpec.rules || "",
          perks: evSpec.perks || "",
          contactInfo: evSpec.contactInfo || "",
          capacity:
            evSpec.capacity === undefined ? null : evSpec.capacity,
          approvedCount: 0,
          waitlistedCount: 0,
          waitlistEnabled: evSpec.waitlistEnabled !== false,
          featured: Boolean(evSpec.featured),
          sortPriority:
            typeof evSpec.sortPriority === "number" ? evSpec.sortPriority : 100,
          editionYear: 2027,
          status: evSpec.status || "open",
          confirmationStatus: evSpec.confirmationStatus || "pending_2027",
          club: hostClub._id,
        });
      }
      stats.events.created++;
    } else {
      let dirty = false;
      const backfill = (field, value) => {
        const normalized = typeof value === "string" ? value.trim() : value;
        if ((!event[field] || String(event[field]).trim() === "") && normalized) {
          event[field] = normalized;
          dirty = true;
        }
      };
      backfill("shortTitle", evSpec.shortTitle);
      backfill("mapLink", evSpec.mapLink);
      backfill("eventType", evSpec.eventType);
      backfill("category", evSpec.category);
      backfill("format", evSpec.format);
      backfill("prize", evSpec.prize);
      backfill("eligibility", evSpec.eligibility);
      backfill("requiredMaterials", evSpec.requiredMaterials);
      backfill("rulesUrl", evSpec.rulesUrl);
      backfill("bannerUrl", evSpec.bannerUrl);
      backfill("bannerAlt", evSpec.bannerAlt);
      backfill("expectations", evSpec.expectations);
      backfill("teamSize", evSpec.teamSize);
      backfill("rules", evSpec.rules);
      backfill("perks", evSpec.perks);
      backfill("contactInfo", evSpec.contactInfo);
      backfill("confirmationStatus", evSpec.confirmationStatus);
      if (!event.date && specDate) {
        event.date = specDate;
        dirty = true;
      }
      if (!event.registrationOpensAt && specOpensAt) {
        event.registrationOpensAt = specOpensAt;
        dirty = true;
      }
      if (!event.registrationDeadline && specDeadline) {
        event.registrationDeadline = specDeadline;
        dirty = true;
      }
      if (
        (!Array.isArray(event.chapters) || event.chapters.length === 0) &&
        Array.isArray(evSpec.chapters) &&
        evSpec.chapters.length > 0
      ) {
        event.chapters = evSpec.chapters;
        dirty = true;
      }
      if (!event.editionYear) {
        event.editionYear = 2027;
        dirty = true;
      }
      if (dirty) {
        if (!dryRun) {
          await event.save();
        }
        stats.events.updated++;
      } else {
        stats.events.skipped++;
      }
    }
  }

  // 3. Seed Initial SiteConfig (only if not yet stored/published in DB)
  let existingSiteConfig = await SiteConfig.findOne({ key: "zephyr-active" });
  if (!existingSiteConfig) {
    if (!dryRun) {
      await SiteConfig.create({
        key: "zephyr-active",
        published: siteConfig,
        draft: siteConfig,
      });
    }
    stats.siteConfig.created++;
  } else if (!existingSiteConfig.published) {
    if (!dryRun) {
      existingSiteConfig.published = siteConfig;
      existingSiteConfig.draft = existingSiteConfig.draft || siteConfig;
      await existingSiteConfig.save();
    }
    stats.siteConfig.updated++;
  } else {
    stats.siteConfig.preserved++;
  }

  log("\n========================================================");
  log(
    dryRun
      ? "✔ Zephyr 2027 Dry-Run Completed (No changes written)"
      : "✔ Zephyr 2027 MongoDB Seeding Completed",
  );
  log("========================================================");
  log(
    `  Chapters (Clubs): Created: ${stats.clubs.created}, Backfilled: ${stats.clubs.updated}, Unchanged: ${stats.clubs.skipped}`,
  );
  log(
    `  2027 Events:     Created: ${stats.events.created}, Backfilled: ${stats.events.updated}, Unchanged: ${stats.events.skipped}`,
  );
  log(
    `  SiteConfig:       Created: ${stats.siteConfig.created}, Backfilled: ${stats.siteConfig.updated}, Preserved: ${stats.siteConfig.preserved}`,
  );
  log("========================================================\n");

  if (disconnectOnComplete && mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    log("✔ Disconnected cleanly from MongoDB");
  }

  return stats;
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const { dryRun, validateOnly } = parseCliArgs(process.argv.slice(2));
  if (validateOnly) {
    try {
      const result = validateSeedDataset(loadSeedData());
      console.log(
        `✔ Seed dataset valid (${result.chapterCount} chapters, ${result.eventCount} events)`,
      );
      process.exit(0);
    } catch (err) {
      console.error("❌ Zephyr 2027 seed validation failed:", err.message);
      process.exit(1);
    }
  }
  seedZephyr2027({ dryRun })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Zephyr 2027 seeding failed:", err.message);
      process.exit(1);
    });
}
