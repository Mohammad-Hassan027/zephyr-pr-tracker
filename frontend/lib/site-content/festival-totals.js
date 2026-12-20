export function formatFestivalCount(count, noun, unavailableLabel) {
  return count === null || count === undefined
    ? unavailableLabel
    : `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function replaceFestivalCountCopy(text, totals) {
  if (typeof text !== "string") return text;

  return text
    .replace(/\{chapterCount\}/gi, () =>
      totals?.publishedChapterCount == null
        ? "Chapter count unavailable"
        : `${totals.publishedChapterCount} chapters`,
    )
    .replace(/\{eventCount\}\s+events?/gi, () =>
      totals?.publishedEventCount == null
        ? "Event count unavailable"
        : `${totals.publishedEventCount} events`,
    )
    .replace(/\{eventCount\}/gi, () =>
      totals?.publishedEventCount == null
        ? "Event count unavailable"
        : String(totals.publishedEventCount),
    )
    .replace(/\b\d+\+?\s+(?:[a-z]+\s+){0,2}chapters?\b/gi, () =>
      formatFestivalCount(
        totals?.publishedChapterCount,
        "chapter",
        "Chapter count unavailable",
      ),
    )
    .replace(/\b\d+\+?\s+(chapter\s+)?events?\b/gi, () =>
      formatFestivalCount(
        totals?.publishedEventCount,
        "event",
        "Event count unavailable",
      ),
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
    Object.entries(prepared.edition).filter(
      ([key]) => key !== "eventCountHeadline" && key !== "chapterCountHeadline",
    ),
  );
  return {
    ...prepared,
    edition: {
      ...edition,
      eventCountLabel: config.edition.eventCountLabel || "Published Events",
      chapterCountLabel:
        config.edition.chapterCountLabel || "Student Chapters & Committees",
    },
    stats: prepared.stats.map((stat) => {
      if (stat.id === "events-count") {
        return {
          ...stat,
          value:
            totals?.publishedEventCount === null ||
            totals?.publishedEventCount === undefined
              ? "Unavailable"
              : String(totals.publishedEventCount),
          helper: totals?.publishedEventCount == null
            ? "Event count unavailable"
            : "Live published events",
        };
      }
      if (stat.id === "chapters-count") {
        return {
          ...stat,
          value:
            totals?.publishedChapterCount === null ||
            totals?.publishedChapterCount === undefined
              ? "Unavailable"
              : String(totals.publishedChapterCount),
          helper: totals?.publishedChapterCount == null
            ? "Chapter count unavailable"
            : "Live approved chapters",
        };
      }
      return stat;
    }),
  };
}
