import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";

import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import { seedZephyr2027 } from "../scripts/seed-zephyr-2027.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import SiteConfig from "../models/SiteConfig.js";

describe("Zephyr 2027 MongoDB Seeder Suite", () => {
  before(async () => {
    await setupTestDb();
  });

  after(async () => {
    await teardownTestDb();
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
});
