/**
 * seed-zephyr-2027.js
 *
 * Idempotent, non-destructive seeder for the official Zephyr 2027 dataset:
 *   1. All 16 participating TCET student chapters & festival committees (Club)
 *   2. All 72 Zephyr 2027 draft events linked to their host chapters (Event)
 *   3. Initial year-aware Zephyr 2027 SiteConfig document (SiteConfig)
 *
 * Safety guarantees:
 * - Deterministic lookup keys (`slug` for clubs, `{ club, slug }` for events, `key: "zephyr-active"` for SiteConfig).
 * - Non-destructive: never deletes existing data and never overwrites organizer-modified
 *   club passwords, event statuses, dates, capacities, or live SiteConfig edits.
 * - Credential safe: never prints passwords or secrets to stdout.
 *
 * Usage:
 *   node scripts/seed-zephyr-2027.js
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

export async function seedZephyr2027({
  disconnectOnComplete = true,
  silent = false,
} = {}) {
  const log = (...args) => {
    if (!silent) console.log(...args);
  };

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri && mongoose.connection.readyState === 0) {
    throw new Error("MONGO_URI environment variable is required to seed MongoDB.");
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(mongoUri);
    log("✔ Connected to MongoDB");
  }

  const { siteConfig, events } = loadSeedData();
  const chapters = Array.isArray(siteConfig?.chapters) ? siteConfig.chapters : [];
  const defaultChapterPassword =
    process.env.ZEPHYR_CHAPTER_SEED_PASSWORD || "ZephyrChapter2027!";
  const passwordHash = await bcrypt.hash(defaultChapterPassword, 10);

  const stats = {
    clubs: { created: 0, updated: 0, skipped: 0 },
    events: { created: 0, updated: 0, skipped: 0 },
    siteConfig: { created: 0, preserved: 0 },
  };

  // 1. Seed / Backfill configured chapters into Club collection
  const clubMap = new Map();
  for (const chapter of chapters) {
    const slug = String(chapter.slug || "").trim().toLowerCase();
    if (!slug) continue;

    const fallbackEmail = `${slug}@zephyr-tech.in`;
    const email = String(chapter.contactEmail || fallbackEmail)
      .trim()
      .toLowerCase();

    let club = await Club.findOne({ $or: [{ slug }, { email }] });
    if (!club) {
      club = await Club.create({
        name: chapter.name,
        slug,
        email,
        passwordHash,
        status: "approved",
        shortName: chapter.shortName || "",
        logoUrl: chapter.logoUrl || "",
        description: chapter.description || "",
        category: chapter.category || "",
        institution:
          chapter.institution ||
          "Thakur College of Engineering and Technology, Mumbai",
        socialLinks: chapter.socialLinks || {},
        contactName: chapter.contactName || "",
        contactRole: chapter.contactRole || "",
        contactPhone: chapter.contactPhone || "",
        contactEmail: chapter.contactEmail || email,
        registrationRules: chapter.registrationRules || "",
        published: chapter.published !== false,
      });
      stats.clubs.created++;
    } else {
      let dirty = false;
      const backfill = (field, value) => {
        if ((!club[field] || String(club[field]).trim() === "") && value) {
          club[field] = value;
          dirty = true;
        }
      };
      backfill("shortName", chapter.shortName);
      backfill("description", chapter.description);
      backfill("category", chapter.category);
      backfill("institution", chapter.institution);
      backfill("contactName", chapter.contactName);
      backfill("contactRole", chapter.contactRole);
      backfill("contactEmail", chapter.contactEmail || email);
      backfill("registrationRules", chapter.registrationRules);
      if (dirty) {
        await club.save();
        stats.clubs.updated++;
      } else {
        stats.clubs.skipped++;
      }
    }

    clubMap.set(slug, club);
  }

  // 2. Seed / Backfill Draft 2027 Events linked to their host Club
  for (const evSpec of Array.isArray(events) ? events : []) {
    const hostClubSlug = String(evSpec?.club?.slug || "")
      .trim()
      .toLowerCase();
    const hostClub = clubMap.get(hostClubSlug);
    if (!hostClub) continue;

    const eventSlug = String(evSpec.slug || "").trim().toLowerCase();
    if (!eventSlug) continue;

    let event = await Event.findOne({ club: hostClub._id, slug: eventSlug });
    if (!event) {
      await Event.create({
        name: evSpec.name,
        shortTitle: evSpec.shortTitle || evSpec.name,
        slug: eventSlug,
        description: evSpec.description || "",
        venue: evSpec.venue || "",
        fee: Number(evSpec.fee || 0),
        date: null, // Unconfirmed 2027 date; stays draft until organizer publishes
        eventType: evSpec.eventType || "Competition",
        category: evSpec.category || "Technology",
        format: evSpec.format || "Offline",
        chapters: Array.isArray(evSpec.chapters) ? evSpec.chapters : [],
        prize: evSpec.prize || "",
        teamSize: evSpec.teamSize || "",
        eligibility: evSpec.eligibility || "",
        requiredMaterials: evSpec.requiredMaterials || "",
        rules: evSpec.rules || "",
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
        status: "draft",
        club: hostClub._id,
      });
      stats.events.created++;
    } else {
      let dirty = false;
      const backfill = (field, value) => {
        if ((!event[field] || String(event[field]).trim() === "") && value) {
          event[field] = value;
          dirty = true;
        }
      };
      backfill("shortTitle", evSpec.shortTitle);
      backfill("eventType", evSpec.eventType);
      backfill("category", evSpec.category);
      backfill("format", evSpec.format);
      backfill("eligibility", evSpec.eligibility);
      backfill("requiredMaterials", evSpec.requiredMaterials);
      backfill("teamSize", evSpec.teamSize);
      backfill("rules", evSpec.rules);
      backfill("contactInfo", evSpec.contactInfo);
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
        await event.save();
        stats.events.updated++;
      } else {
        stats.events.skipped++;
      }
    }
  }

  // 3. Seed Initial SiteConfig (only if not yet stored/published in DB)
  const now = new Date();
  let existingSiteConfig = await SiteConfig.findOne({ key: "zephyr-active" });
  if (!existingSiteConfig) {
    await SiteConfig.create({
      key: "zephyr-active",
      published: siteConfig,
      draft: siteConfig,
      publishedAt: now,
      publishedBy: "seed-zephyr-2027",
      updatedBy: "seed-zephyr-2027",
      auditLog: [
        {
          action: "published",
          editor: "seed-zephyr-2027",
          editorRole: "system",
          summary: "Initial Zephyr 2027 baseline configuration seeded into MongoDB",
          timestamp: now,
        },
      ],
    });
    stats.siteConfig.created++;
  } else if (!existingSiteConfig.published) {
    existingSiteConfig.published = siteConfig;
    existingSiteConfig.draft = existingSiteConfig.draft || siteConfig;
    existingSiteConfig.publishedAt = now;
    existingSiteConfig.publishedBy = "seed-zephyr-2027";
    existingSiteConfig.updatedBy = "seed-zephyr-2027";
    existingSiteConfig.auditLog.push({
      action: "published",
      editor: "seed-zephyr-2027",
      editorRole: "system",
      summary: "Backfilled published Zephyr 2027 baseline configuration",
      timestamp: now,
    });
    await existingSiteConfig.save();
    stats.siteConfig.created++;
  } else {
    stats.siteConfig.preserved++;
  }

  log("\n========================================================");
  log("✔ Zephyr 2027 MongoDB Seeding Completed");
  log("========================================================");
  log(
    `  Chapters (Clubs): Created: ${stats.clubs.created}, Backfilled: ${stats.clubs.updated}, Unchanged: ${stats.clubs.skipped}`,
  );
  log(
    `  2027 Draft Events: Created: ${stats.events.created}, Backfilled: ${stats.events.updated}, Unchanged: ${stats.events.skipped}`,
  );
  log(
    `  SiteConfig:       Created: ${stats.siteConfig.created}, Preserved: ${stats.siteConfig.preserved}`,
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
  seedZephyr2027()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Zephyr 2027 seeding failed:", err.message);
      process.exit(1);
    });
}
