import { isEventPubliclyVisible } from "./event-lifecycle.js";

function getClubSlug(club) {
  if (typeof club === "string") return club.trim().toLowerCase();
  return typeof club?.slug === "string" ? club.slug.trim().toLowerCase() : "";
}

function isPublishedClub(club) {
  const slug = typeof club?.slug === "string" ? club.slug.trim().toLowerCase() : "";
  return (
    club &&
    (!club.status || club.status === "approved") &&
    club.published !== false &&
    club.archived !== true &&
    slug !== "" &&
    slug !== "t" &&
    !slug.startsWith("presentation-")
  );
}

function isCountableEvent(event, year, now, publishedClubSlugs) {
  if (
    !event ||
    event.published === false ||
    event.archived === true ||
    (event.editionYear ?? year) !== year ||
    !isEventPubliclyVisible(event, now)
  ) {
    return false;
  }

  const clubSlug = getClubSlug(event.club);
  const eventSlug = String(event.slug || "").toLowerCase();
  const eventName = String(event.name || "").toLowerCase();
  return Boolean(
    clubSlug &&
      clubSlug !== "t" &&
      !clubSlug.startsWith("presentation-") &&
      !eventSlug.startsWith("browser-verification") &&
      !eventName.includes("browser verification") &&
      !eventSlug.startsWith("presentation-") &&
      publishedClubSlugs.has(clubSlug),
  );
}

export function buildFestivalTotals({
  clubs,
  events,
  year,
  now = new Date(),
  clubsAvailable = true,
  eventsAvailable = true,
}) {
  const publishedClubSlugs = new Set(
    (Array.isArray(clubs) ? clubs : [])
      .filter(isPublishedClub)
      .map((club) => club.slug.trim().toLowerCase()),
  );

  const uniqueEvents = new Set();
  for (const event of Array.isArray(events) ? events : []) {
    if (!isCountableEvent(event, year, now, publishedClubSlugs)) continue;
    const identity =
      typeof event._id === "string" && event._id
        ? event._id
        : `${getClubSlug(event.club)}:${String(event.slug || "")}`;
    if (identity !== ":") uniqueEvents.add(identity);
  }

  return {
    year,
    publishedEventCount:
      clubsAvailable && eventsAvailable ? uniqueEvents.size : null,
    publishedChapterCount: clubsAvailable ? publishedClubSlugs.size : null,
  };
}

function replaceFestivalCountCopy(text, totals) {
  if (typeof text !== "string") return text;
  return text
    .replace(/\{chapterCount\}/gi, () =>
      totals.publishedChapterCount == null
        ? "Chapter count unavailable"
        : `${totals.publishedChapterCount} chapters`,
    )
    .replace(/\{eventCount\}\s+events?/gi, () =>
      totals.publishedEventCount == null
        ? "Event count unavailable"
        : `${totals.publishedEventCount} events`,
    )
    .replace(/\{eventCount\}/gi, () =>
      totals.publishedEventCount == null
        ? "Event count unavailable"
        : String(totals.publishedEventCount),
    )
    .replace(/\b\d+\+?\s+(?:[a-z]+\s+){0,2}chapters?\b/gi, () =>
      totals.publishedChapterCount == null
        ? "Chapter count unavailable"
        : `${totals.publishedChapterCount} chapters`,
    )
    .replace(/\b\d+\+?\s+(?:chapter\s+)?events?\b/gi, () =>
      totals.publishedEventCount == null
        ? "Event count unavailable"
        : `${totals.publishedEventCount} events`,
    );
}

export function preparePublicSiteConfig(config, totals) {
  const replaceStrings = (value) => {
    if (typeof value === "string") return replaceFestivalCountCopy(value, totals);
    if (Array.isArray(value)) return value.map(replaceStrings);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, replaceStrings(child)]),
      );
    }
    return value;
  };
  const prepared = replaceStrings(config);
  const edition = Object.fromEntries(
    Object.entries(prepared.edition || {}).filter(
      ([key]) => key !== "eventCountHeadline" && key !== "chapterCountHeadline",
    ),
  );

  return {
    ...prepared,
    edition,
    stats: (prepared.stats || []).map((stat) => {
      if (stat.id === "events-count") {
        return {
          ...stat,
          value: totals.publishedEventCount == null
            ? "Unavailable"
            : String(totals.publishedEventCount),
          helper: totals.publishedEventCount == null
            ? "Event count unavailable"
            : "Live published events",
        };
      }
      if (stat.id === "chapters-count") {
        return {
          ...stat,
          value: totals.publishedChapterCount == null
            ? "Unavailable"
            : String(totals.publishedChapterCount),
          helper: totals.publishedChapterCount == null
            ? "Chapter count unavailable"
            : "Live approved chapters",
        };
      }
      return stat;
    }),
  };
}

export async function getPublishedFestivalTotals({ Club, Event, year, now = new Date() }) {
  const clubFilter = {
    status: "approved",
    published: { $ne: false },
    archived: { $ne: true },
  };

  const clubs = await Club.find(clubFilter)
    .select("slug status published archived")
    .lean();
  const events = await Event.find({
    editionYear: year,
    status: "open",
    published: { $ne: false },
    archived: { $ne: true },
    date: { $exists: true, $ne: null, $gt: now },
    club: { $in: clubs.map((club) => club._id) },
  })
    .populate("club", "slug status published archived")
    .select("_id slug editionYear status published archived date club")
    .lean();

  return buildFestivalTotals({ clubs, events, year, now });
}
