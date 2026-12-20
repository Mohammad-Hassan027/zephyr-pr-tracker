import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preparePublicSiteConfig, replaceFestivalCountCopy } from "../lib/site-content/festival-totals.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const festivalTotals = {
  year: 2027,
  publishedEventCount: 72,
  publishedChapterCount: 16,
};

assert.equal(
  replaceFestivalCountCopy("Explore 61+ events across all 17 specialized chapters", festivalTotals),
  "Explore 72 events across all 16 chapters",
);

const configWithOldCopy = {
  edition: {
    year: 2027,
    eventCountLabel: "Published Events",
    chapterCountLabel: "Student Chapters & Committees",
    eventCountHeadline: "61+ Chapter Events",
    chapterCountHeadline: "17 Student Chapters & Committees",
  },
  stats: [
    { id: "events-count", label: "Events", value: "61+", helper: "Old" },
    { id: "chapters-count", label: "Chapters", value: "17", helper: "Old" },
  ],
  homepageCards: [
    {
      id: "events-directory",
      description: "Explore events across all 17 chapters.",
      ctaLabel: "Explore 61+ events",
    },
  ],
};
const resolvedConfig = preparePublicSiteConfig(configWithOldCopy, festivalTotals);

assert.equal(resolvedConfig.stats.find((stat) => stat.id === "events-count").value, "72");
assert.equal(resolvedConfig.stats.find((stat) => stat.id === "chapters-count").value, "16");
assert.equal(resolvedConfig.homepageCards[0].description, "Explore events across all 16 chapters.");
assert.equal(resolvedConfig.homepageCards[0].ctaLabel, "Explore 72 events");
assert.equal(resolvedConfig.edition.eventCountHeadline, undefined);
assert.equal(
  replaceFestivalCountCopy("Explore {eventCount} events across {chapterCount}", {
    year: 2027,
    publishedEventCount: null,
    publishedChapterCount: null,
  }),
  "Explore Event count unavailable across Chapter count unavailable",
);

const sourceFiles = [
  "app/page.tsx",
  "app/about/page.tsx",
  "app/events/page.tsx",
  "app/clubs/page.tsx",
  "features/events-directory/EventsDirectory.tsx",
  "components/Header.tsx",
  "components/Footer.tsx",
  "app/layout.tsx",
];
for (const relativePath of sourceFiles) {
  const source = fs.readFileSync(path.join(rootDir, relativePath), "utf8");
  assert.doesNotMatch(source, /61\+|16 Chapters|17 Chapters/i, `${relativePath} has no hard-coded public totals`);
}
for (const relativePath of [
  "app/page.tsx",
  "app/about/page.tsx",
  "app/events/page.tsx",
  "app/clubs/page.tsx",
]) {
  const source = fs.readFileSync(path.join(rootDir, relativePath), "utf8");
  assert.match(source, /festivalTotals/, `${relativePath} consumes the shared FestivalTotals view model`);
}
assert.match(
  fs.readFileSync(path.join(rootDir, "app/clubs/ClubsSearch.tsx"), "utf8"),
  /aria-label=\{\`/,
  "Club total accessibility label is generated from live totals",
);

console.log("Festival total rendering and public-copy regression tests passed.");
