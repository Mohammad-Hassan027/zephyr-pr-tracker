import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import {
  seedZephyr2027,
  validateSeedDataset,
} from "../scripts/seed-zephyr-2027.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import SiteConfig from "../models/SiteConfig.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_DATA_PATH = path.join(
  __dirname,
  "..",
  "data",
  "zephyr-2027-seed-data.json",
);
const loadSeedData = () => JSON.parse(fs.readFileSync(SEED_DATA_PATH, "utf8"));

describe("Zephyr 2027 MongoDB Seeder Suite", () => {
  let originalSeedPassword;

  before(async () => {
    originalSeedPassword = process.env.ZEPHYR_CHAPTER_SEED_PASSWORD;
    process.env.ZEPHYR_CHAPTER_SEED_PASSWORD = "test-chapter-seed-password";
    await setupTestDb();
  });

  after(async () => {
    if (originalSeedPassword === undefined) {
      delete process.env.ZEPHYR_CHAPTER_SEED_PASSWORD;
    } else {
      process.env.ZEPHYR_CHAPTER_SEED_PASSWORD = originalSeedPassword;
    }
    await teardownTestDb();
  });

  it("0. Refuses to seed outside development without ZEPHYR_CHAPTER_SEED_PASSWORD", async () => {
    if (process.env.NODE_ENV === "development") {
      return; // A development fallback is intentional.
    }
    const saved = process.env.ZEPHYR_CHAPTER_SEED_PASSWORD;
    delete process.env.ZEPHYR_CHAPTER_SEED_PASSWORD;
    try {
      await assert.rejects(
        () =>
          seedZephyr2027({
            disconnectOnComplete: false,
            silent: true,
          }),
        /ZEPHYR_CHAPTER_SEED_PASSWORD is required outside development/,
      );
    } finally {
      process.env.ZEPHYR_CHAPTER_SEED_PASSWORD = saved;
    }
  });

  it("1. Seeds all 16 chapters, 72 draft 2027 events, and SiteConfig cleanly", async () => {
    const stats = await seedZephyr2027({
      disconnectOnComplete: false,
      silent: true,
    });

    assert.equal(stats.clubs.created, 16, "Expected 16 chapter clubs created");
    assert.equal(stats.events.created, 72, "Expected 72 draft 2027 events created");
    assert.equal(stats.siteConfig.created, 1, "Expected 1 SiteConfig created");

    const csi = await Club.findOne({ slug: "csi" });
    assert.ok(csi, "CSI chapter club must exist");
    assert.equal(csi.status, "approved");
    assert.equal(csi.shortName, "CSI");

    const hackathon = await Event.findOne({
      club: csi._id,
      slug: "csi-zephyr-hackathon-2027",
    });
    assert.ok(hackathon, "CSI Hackathon event must exist");
    assert.equal(hackathon.status, "draft");
    assert.equal(hackathon.editionYear, 2027);
    assert.equal(hackathon.confirmationStatus, "pending_2027");

    const siteDoc = await SiteConfig.findOne({ key: "zephyr-active" });
    assert.ok(siteDoc?.published, "SiteConfig published document must exist");
    assert.equal(siteDoc.published.edition.year, 2027);
  });

  it("2. Re-running seeder is idempotent and preserves organizer edits", async () => {
    const csi = await Club.findOne({ slug: "csi" });
    csi.name = "CSI Custom Organizer Name";
    await csi.save();

    const siteDoc = await SiteConfig.findOne({ key: "zephyr-active" });
    siteDoc.published = {
      ...siteDoc.published,
      edition: { ...siteDoc.published.edition, datesSummary: "Feb 2027 Confirmed" },
    };
    await siteDoc.save();

    const stats2 = await seedZephyr2027({
      disconnectOnComplete: false,
      silent: true,
    });

    assert.equal(stats2.clubs.created, 0, "Should not duplicate clubs");
    assert.equal(stats2.events.created, 0, "Should not duplicate events");
    assert.equal(stats2.siteConfig.preserved, 1, "Should preserve customized SiteConfig");

    const refreshedCsi = await Club.findOne({ slug: "csi" });
    assert.equal(refreshedCsi.name, "CSI Custom Organizer Name");

    const refreshedSite = await SiteConfig.findOne({ key: "zephyr-active" });
    assert.equal(refreshedSite.published.edition.datesSummary, "Feb 2027 Confirmed");
  });

  it("3. Preflight validation rejects malformed or inconsistently linked datasets", () => {
    const raw = loadSeedData();
    assert.deepEqual(validateSeedDataset(raw), {
      chapterCount: 16,
      eventCount: 72,
    });

    const expectInvalid = (mutate, pattern) => {
      const data = JSON.parse(JSON.stringify(raw));
      mutate(data);
      assert.throws(() => validateSeedDataset(data), pattern);
    };

    expectInvalid((data) => {
      data.siteConfig.chapters[1].slug = data.siteConfig.chapters[0].slug;
    }, /duplicate chapter slug/);

    expectInvalid((data) => {
      data.siteConfig.chapters[0].contactEmail =
        data.siteConfig.chapters[1].contactEmail;
    }, /duplicate chapter contactEmail/);

    expectInvalid((data) => {
      data.events[0].club.slug = "not-a-real-chapter";
    }, /unknown host club/);

    expectInvalid((data) => {
      data.events[1].slug = data.events[0].slug;
      data.events[1].club.slug = data.events[0].club.slug;
    }, /duplicate event/);

    expectInvalid((data) => {
      data.events[0].eventType = "Lecture";
    }, /eventType 'Lecture' is invalid/);

    expectInvalid((data) => {
      data.events[0].category = "Astrology";
    }, /category 'Astrology' is invalid/);

    expectInvalid((data) => {
      data.events[0].format = "Telepathic";
    }, /format 'Telepathic' is invalid/);

    expectInvalid((data) => {
      data.events[0].fee = -1;
    }, /fee must be a non-negative number/);

    expectInvalid((data) => {
      data.events[0].capacity = -2;
    }, /capacity must be a non-negative integer or null/);

    expectInvalid((data) => {
      data.events[0].confirmationStatus = "maybe_2027";
    }, /confirmationStatus 'maybe_2027' is invalid/);

    expectInvalid((data) => {
      delete data.events;
    }, /events must be a non-empty array/);

    expectInvalid((data) => {
      delete data.siteConfig.chapters;
    }, /siteConfig.chapters must be a non-empty array/);
  });
});
