import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import {
  parseCliArgs,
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

  it("1. Seeds all 16 chapters, 72 open 2027 events, and SiteConfig cleanly", async () => {
    const stats = await seedZephyr2027({
      disconnectOnComplete: false,
      silent: true,
    });

    assert.equal(stats.clubs.created, 16, "Expected 16 chapter clubs created");
    assert.equal(stats.events.created, 72, "Expected 72 2027 events created");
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
    assert.equal(hackathon.status, "open");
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

    expectInvalid((data) => {
      data.siteConfig.chapters[0].category = "Unlisted Category";
    }, /category 'Unlisted Category' is invalid/);

    expectInvalid((data) => {
      data.siteConfig.chapters[0].logoUrl = "javascript:alert(1)";
    }, /must use http:\/\/ or https:\/\//);

    expectInvalid((data) => {
      data.siteConfig.chapters[0].socialLinks = {
        instagram: "not-a-url",
      };
    }, /socialLinks\.instagram/);

    expectInvalid((data) => {
      data.events[0].status = "archived";
    }, /status 'archived' is invalid/);

    expectInvalid((data) => {
      data.events[0].bannerUrl = "data:image/svg+xml,<svg/>";
    }, /bannerUrl must use http:\/\/ or https:\/\//);

    expectInvalid((data) => {
      data.events[0].date = "not-a-date";
    }, /not a valid ISO date/);

    expectInvalid((data) => {
      data.events[0].date = "2027-02-10T10:00:00.000Z";
      data.events[0].registrationDeadline = "2027-02-12T10:00:00.000Z";
    }, /registrationDeadline must be on or before event date/);

    expectInvalid((data) => {
      data.events[0].registrationOpensAt = "2027-02-05T10:00:00.000Z";
      data.events[0].registrationDeadline = "2027-02-02T10:00:00.000Z";
    }, /registrationOpensAt must be on or before registrationDeadline/);

    expectInvalid((data) => {
      data.siteConfig.featuredEventSlugs.push("non-existent-event-slug");
    }, /featuredEventSlugs references unknown event/);

    expectInvalid((data) => {
      data.siteConfig.sponsors[0].websiteUrl = "ftp://invalid.example.com";
    }, /sponsors\[0\]\.websiteUrl must use http:\/\/ or https:\/\//);

    expectInvalid((data) => {
      data.siteConfig.contacts[0].email = "bad-email";
    }, /contacts\[0\]\.email 'bad-email' is invalid/);
  });

  it("4. Backfills new club & event fields without overwriting organizer edits", async () => {
    const csi = await Club.findOne({ slug: "csi" });
    csi.socialLinks = {
      instagram: "https://instagram.com/csi_organizer_override",
      linkedin: "",
      website: "",
    };
    await csi.save();

    const hackathon = await Event.findOne({
      club: csi._id,
      slug: "csi-zephyr-hackathon-2027",
    });
    hackathon.bannerUrl = "";
    hackathon.bannerAlt = "";
    hackathon.prize = "";
    hackathon.date = null;
    hackathon.status = "draft";
    await hackathon.save();

    const customDataset = loadSeedData();
    const csiChapter = customDataset.siteConfig.chapters.find((c) => c.slug === "csi");
    csiChapter.logoUrl = "https://res.cloudinary.com/demo/image/upload/csi.png";
    csiChapter.contactPhone = "+91 98765 00001";
    csiChapter.socialLinks = {
      instagram: "https://instagram.com/csi_seed_should_not_override",
      linkedin: "https://linkedin.com/company/csi-tcet",
      website: "https://csi-tcet.example.org",
    };

    const seedHackathon = customDataset.events.find(
      (e) => e.slug === "csi-zephyr-hackathon-2027",
    );
    seedHackathon.bannerUrl = "https://res.cloudinary.com/demo/image/upload/hack.png";
    seedHackathon.bannerAlt = "Zephyr Hackathon banner";
    seedHackathon.mapLink = "https://maps.google.com/?q=TCET+Mumbai";
    seedHackathon.rulesUrl = "https://zephyr-tech.example.org/rules.pdf";
    seedHackathon.expectations = "24-hour sprint with mentor checkpoints.";
    seedHackathon.perks = "Certificates and meals.";
    seedHackathon.prize = "₹50,000";
    seedHackathon.date = "2027-02-20T09:00:00.000Z";
    seedHackathon.registrationOpensAt = "2027-01-10T00:00:00.000Z";
    seedHackathon.registrationDeadline = "2027-02-15T23:59:59.000Z";
    seedHackathon.status = "open";

    const stats = await seedZephyr2027({
      disconnectOnComplete: false,
      silent: true,
      dataset: customDataset,
    });
    assert.equal(stats.clubs.updated, 1);
    assert.equal(stats.events.updated, 1);

    const refreshedCsi = await Club.findOne({ slug: "csi" });
    assert.equal(
      refreshedCsi.logoUrl,
      "https://res.cloudinary.com/demo/image/upload/csi.png",
    );
    assert.equal(refreshedCsi.contactPhone, "+91 98765 00001");
    assert.equal(
      refreshedCsi.socialLinks.instagram,
      "https://instagram.com/csi_organizer_override",
      "Must preserve organizer-set social link",
    );
    assert.equal(
      refreshedCsi.socialLinks.linkedin,
      "https://linkedin.com/company/csi-tcet",
    );
    assert.equal(
      refreshedCsi.socialLinks.website,
      "https://csi-tcet.example.org",
    );

    const refreshedHackathon = await Event.findOne({
      club: csi._id,
      slug: "csi-zephyr-hackathon-2027",
    });
    assert.equal(
      refreshedHackathon.bannerUrl,
      "https://res.cloudinary.com/demo/image/upload/hack.png",
    );
    assert.equal(refreshedHackathon.bannerAlt, "Zephyr Hackathon banner");
    assert.equal(
      refreshedHackathon.mapLink,
      "https://maps.google.com/?q=TCET+Mumbai",
    );
    assert.equal(
      refreshedHackathon.rulesUrl,
      "https://zephyr-tech.example.org/rules.pdf",
    );
    assert.equal(
      refreshedHackathon.expectations,
      "24-hour sprint with mentor checkpoints.",
    );
    assert.equal(refreshedHackathon.perks, "Certificates and meals.");
    assert.equal(refreshedHackathon.prize, "₹50,000");
    assert.equal(
      refreshedHackathon.date.toISOString(),
      "2027-02-20T09:00:00.000Z",
    );
    assert.equal(
      refreshedHackathon.status,
      "draft",
      "Must not overwrite organizer event status",
    );
  });

  it("5. dryRun mode reports planned writes without modifying MongoDB", async () => {
    const dataset = loadSeedData();
    dataset.siteConfig.chapters.push({
      slug: "dry-run-chapter",
      shortName: "DRC",
      name: "Dry Run Chapter",
      category: "Computing & Security",
      description: "Temporary dry-run chapter.",
      contactEmail: "dry-run-chapter@example.test",
      published: true,
    });
    dataset.events.push({
      name: "Dry Run Event",
      slug: "dry-run-event-2027",
      club: { slug: "dry-run-chapter" },
      eventType: "Workshop",
      category: "Technology",
      format: "Online",
      fee: 0,
      capacity: 50,
      status: "draft",
      confirmationStatus: "pending_2027",
    });

    const stats = await seedZephyr2027({
      disconnectOnComplete: false,
      silent: true,
      dryRun: true,
      dataset,
    });
    assert.equal(stats.dryRun, true);
    assert.equal(stats.clubs.created, 1);
    assert.equal(stats.events.created, 1);

    const savedClub = await Club.findOne({ slug: "dry-run-chapter" });
    assert.equal(savedClub, null, "dryRun must not insert club");
    const savedEvent = await Event.findOne({ slug: "dry-run-event-2027" });
    assert.equal(savedEvent, null, "dryRun must not insert event");

    assert.deepEqual(parseCliArgs(["--dry-run"]), {
      dryRun: true,
      validateOnly: false,
    });
    assert.deepEqual(parseCliArgs(["--validate-only"]), {
      dryRun: false,
      validateOnly: true,
    });
  });
});
