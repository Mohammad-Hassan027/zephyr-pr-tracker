import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import { app } from "../server.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import SiteConfig from "../models/SiteConfig.js";

let server;
let baseUrl;

describe("public festival total APIs", () => {
  before(async () => {
    await setupTestDb();
    const clubs = Array.from({ length: 16 }, (_, index) => ({
      name: `Published Club ${index + 1}`,
      slug: `published-club-${index + 1}`,
      email: `published-club-${index + 1}@example.test`,
      passwordHash: "test-hash",
      status: "approved",
      published: true,
    }));
    const createdClubs = await Club.create(clubs);
    const primaryClub = createdClubs[0];
    const futureDate = new Date("2027-02-20T10:00:00.000Z");
    const publishedEvents = Array.from({ length: 72 }, (_, index) => ({
      name: `Published Event ${index + 1}`,
      slug: `published-event-${index + 1}`,
      club: createdClubs[index % createdClubs.length]._id,
      status: "open",
      published: true,
      editionYear: 2027,
      date: futureDate,
    }));
    const excludedEvents = [
      { name: "Draft", slug: "draft", club: primaryClub._id, status: "draft", date: futureDate },
      { name: "Closed", slug: "closed", club: primaryClub._id, status: "closed", date: futureDate },
      { name: "Completed", slug: "completed", club: primaryClub._id, status: "completed", date: futureDate },
      { name: "Expired", slug: "expired", club: primaryClub._id, status: "open", date: new Date("2026-01-01T00:00:00.000Z") },
      { name: "Unpublished", slug: "unpublished", club: primaryClub._id, status: "open", published: false, date: futureDate },
      { name: "Archived", slug: "archived", club: primaryClub._id, status: "open", archived: true, date: futureDate },
      { name: "Wrong edition", slug: "wrong-edition", club: primaryClub._id, status: "open", editionYear: 2026, date: futureDate },
    ];

    await Club.create([
      {
        name: "Hidden Club",
        slug: "hidden-club",
        email: "hidden-club@example.test",
        passwordHash: "test-hash",
        status: "approved",
        published: false,
      },
      {
        name: "Archived Club",
        slug: "archived-club",
        email: "archived-club@example.test",
        passwordHash: "test-hash",
        status: "approved",
        archived: true,
      },
      {
        name: "Pending Club",
        slug: "pending-club",
        email: "pending-club@example.test",
        passwordHash: "test-hash",
        status: "pending",
      },
    ]);
    await Event.create([
      ...publishedEvents,
      ...excludedEvents.map((event) => ({ editionYear: 2027, ...event })),
      {
        name: "Hidden club event",
        slug: "hidden-club-event",
        club: (await Club.findOne({ slug: "hidden-club" }))._id,
        status: "open",
        editionYear: 2027,
        date: futureDate,
      },
    ]);
    await SiteConfig.create({
      key: "zephyr-active",
      published: {
        edition: {
          year: 2027,
          eventCountHeadline: "61+ Chapter Events",
          chapterCountHeadline: "17 Student Chapters & Committees",
        },
        stats: [
          { id: "events-count", label: "Events", value: "61+" },
          { id: "chapters-count", label: "Chapters", value: "17" },
        ],
        homepageCards: [
          {
            id: "events-directory",
            description: "Explore events across all 17 chapters.",
            ctaLabel: "Explore 61+ events",
          },
        ],
      },
    });

    server = app.listen(0);
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
    await teardownTestDb();
  });

  it("returns matching published event and approved club totals", async () => {
    const [eventsResponse, clubsResponse, configResponse] = await Promise.all([
      fetch(`${baseUrl}/api/events`),
      fetch(`${baseUrl}/api/clubs`),
      fetch(`${baseUrl}/api/site-config`),
    ]);
    const [events, clubs, siteConfig] = await Promise.all([
      eventsResponse.json(),
      clubsResponse.json(),
      configResponse.json(),
    ]);

    assert.equal(eventsResponse.status, 200);
    assert.equal(clubsResponse.status, 200);
    assert.equal(configResponse.status, 200);
    assert.equal(events.length, 72);
    assert.equal(clubs.length, 16);
    assert.deepEqual(siteConfig.festivalTotals, {
      year: 2027,
      publishedEventCount: events.length,
      publishedChapterCount: clubs.length,
    });
    assert.equal(siteConfig.config.edition.eventCountHeadline, undefined);
    assert.equal(siteConfig.config.edition.chapterCountHeadline, undefined);
    assert.equal(siteConfig.config.stats[0].value, "72");
    assert.equal(siteConfig.config.stats[1].value, "16");
    assert.equal(siteConfig.config.homepageCards[0].description, "Explore events across all 16 chapters.");
    assert.equal(siteConfig.config.homepageCards[0].ctaLabel, "Explore 72 events");
  });
});
