/**
 * Pure domain & view-model helper for public event discovery (/events).
 * Kept framework-agnostic so both React components and Node tests can execute it.
 */

const { getEventDetailState } = require("./event-detail-state.js");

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
const STATUS_FILTERS = ["open", "opening_soon", "full"];
const FEE_FILTERS = ["all", "free", "paid"];
const DATE_FILTERS = ["upcoming", "this_week", "this_month"];
const SORT_OPTIONS = [
  "recommended",
  "soonest",
  "price_asc",
  "most_popular",
  "newest",
];

const CLOSING_SOON_WINDOW_MS = 72 * 60 * 60 * 1000;
const CLOSING_SOON_SEATS_THRESHOLD = 5;

function cleanOptionalText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function resolveEventType(event) {
  const explicit = cleanOptionalText(event?.eventType);
  if (explicit) {
    const matched = EVENT_TYPES.find(
      (item) => item.toLowerCase() === explicit.toLowerCase(),
    );
    if (matched) return matched;
  }

  const text = `${event?.name || ""} ${event?.description || ""}`.toLowerCase();
  if (!text.trim()) return "Other";

  if (
    /\b(workshop|workshops|masterclass|bootcamp|seminar|hands-on|training|tutorial|session|webinar)\b/i.test(
      text,
    )
  ) {
    return "Workshop";
  }
  if (
    /\b(fest|festival|carnival|symposium|expo|conclave|summit)\b/i.test(text)
  ) {
    return "Fest";
  }
  if (/\b(social|meetup|mixer|networking|hangout|jam|night)\b/i.test(text)) {
    return "Social";
  }
  if (
    /\b(competition|competitions|hackathon|hack|war|wars|challenge|contest|tournament|championship|hunt|quiz|ctf|race|battle|debate|case)\b/i.test(
      text,
    )
  ) {
    return "Competition";
  }

  return "Other";
}

function resolveEventCategory(event) {
  const explicit = cleanOptionalText(event?.category);
  if (explicit) {
    const matched = EVENT_CATEGORIES.find(
      (item) => item.toLowerCase() === explicit.toLowerCase(),
    );
    if (matched) return matched;
  }

  const clubName =
    event?.club && typeof event.club === "object" ? event.club.name || "" : "";
  const text =
    `${event?.name || ""} ${event?.description || ""} ${clubName}`.toLowerCase();
  if (!text.trim()) return "Other";

  if (
    /\b(tech|coding|code|programming|algorithm|algorithms|software|cloud|ai|ml|data|cyber|ctf|robotics|robo|hack|hackathon|web|app|dev|computing|next\.js|react|engineering)\b/i.test(
      text,
    )
  ) {
    return "Technology";
  }
  if (
    /\b(gaming|esports|e-sports|valorant|bgmi|chess|fifa|pubg|minecraft|arcade)\b/i.test(
      text,
    )
  ) {
    return "Gaming";
  }
  if (
    /\b(sports|cricket|football|badminton|basketball|athletics|marathon|volleyball|tennis|futsal)\b/i.test(
      text,
    )
  ) {
    return "Sports";
  }
  if (
    /\b(culture|cultural|music|dance|drama|theatre|literary|poetry|film|singing|band)\b/i.test(
      text,
    )
  ) {
    return "Culture";
  }
  if (
    /\b(business|startup|pitch|entrepreneur|finance|marketing|management|mun|commerce|venture|e-cell)\b/i.test(
      text,
    )
  ) {
    return "Business";
  }
  if (
    /\b(creative|design|ui\/ux|figma|photography|poster|canvas|sketch|riddle|treasure|art)\b/i.test(
      text,
    )
  ) {
    return "Creative";
  }

  return "Other";
}

function resolveEventFormat(event) {
  const explicit = cleanOptionalText(event?.format);
  if (explicit) {
    if (explicit.toLowerCase() === "online") return "Online";
    if (explicit.toLowerCase() === "offline") return "Offline";
    if (explicit.toLowerCase() === "hybrid") return "Hybrid";
  }

  const venue = cleanOptionalText(event?.venue);
  if (!venue) return null;

  if (/\bhybrid\b/i.test(venue)) {
    return "Hybrid";
  }

  if (
    /\b(online|virtual|remote|zoom|google meet|meet\.google|teams|discord|webinar|livestream)\b/i.test(
      venue,
    )
  ) {
    return "Online";
  }

  return "Offline";
}

function resolveEventTime(event) {
  const explicitTime = cleanOptionalText(event?.time);
  if (explicitTime) return explicitTime;

  if (!event?.date) return null;
  const parsed = new Date(event.date);
  if (Number.isNaN(parsed.getTime())) return null;

  // Date-only values created from <input type="date"> serialize as midnight UTC.
  // Omit time rather than showing a misleading timezone-shifted clock value.
  if (
    parsed.getUTCHours() === 0 &&
    parsed.getUTCMinutes() === 0 &&
    parsed.getUTCSeconds() === 0 &&
    parsed.getUTCMilliseconds() === 0
  ) {
    return null;
  }
  if (
    parsed.getUTCHours() === 23 &&
    parsed.getUTCMinutes() === 59 &&
    parsed.getUTCSeconds() === 59 &&
    parsed.getUTCMilliseconds() === 999
  ) {
    return null;
  }
  if (
    parsed.getHours() === 23 &&
    parsed.getMinutes() === 59 &&
    parsed.getSeconds() === 59 &&
    parsed.getMilliseconds() === 999
  ) {
    return null;
  }

  return parsed.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatShortDate(isoDate) {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function resolveAvailabilityState(detail, event, now = new Date()) {
  const refTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const regStatus = detail.registrationStatus;

  if (
    regStatus === "closed" ||
    regStatus === "completed" ||
    regStatus === "expired"
  ) {
    return {
      kind: "closed",
      tone: "rose",
      label: "Registration closed",
      spotsLabel: null,
      srLabel: `Registration closed: ${detail.registrationStatusDescription}`,
      isClosingSoon: false,
    };
  }

  if (regStatus === "draft") {
    return {
      kind: "draft",
      tone: "zinc",
      label: "Not yet open",
      spotsLabel: null,
      srLabel: "Registration not yet open",
      isClosingSoon: false,
    };
  }

  if (regStatus === "opening_soon") {
    return {
      kind: "opening_soon",
      tone: "amber",
      label: "Opening soon",
      spotsLabel: null,
      srLabel: "Registration opens soon",
      isClosingSoon: false,
    };
  }

  if (regStatus === "full") {
    if (detail.waitlistEnabled) {
      return {
        kind: "waitlist",
        tone: "purple",
        label: "Waitlist open",
        spotsLabel:
          detail.waitlistedCount > 0
            ? `${detail.waitlistedCount} on waitlist`
            : "Capacity full · waitlist available",
        srLabel: `Sold out for confirmed seats; waitlist open (${detail.waitlistedCount} waiting)`,
        isClosingSoon: false,
      };
    }
    return {
      kind: "sold_out",
      tone: "rose",
      label: "Sold out",
      spotsLabel: "0 spots left",
      srLabel: "Sold out: all spots have been filled",
      isClosingSoon: false,
    };
  }

  // Registration is open
  const deadlineMs = event?.registrationDeadline
    ? new Date(event.registrationDeadline).getTime()
    : NaN;
  const eventMs = detail.isoDate ? new Date(detail.isoDate).getTime() : NaN;
  const targetCloseMs = Number.isFinite(deadlineMs) ? deadlineMs : eventMs;
  const timeLeftMs = Number.isFinite(targetCloseMs)
    ? targetCloseMs - refTime
    : Infinity;
  const isTimeClosingSoon =
    timeLeftMs > 0 && timeLeftMs <= CLOSING_SOON_WINDOW_MS;
  const isLowSeats =
    detail.remainingSpots !== null &&
    detail.remainingSpots > 0 &&
    (detail.remainingSpots <= CLOSING_SOON_SEATS_THRESHOLD ||
      (detail.capacity !== null &&
        detail.capacity > 0 &&
        detail.remainingSpots / detail.capacity <= 0.15));

  const isClosingSoon = Boolean(isTimeClosingSoon || isLowSeats);
  const spotsLabel =
    detail.remainingSpots !== null
      ? `${detail.remainingSpots} ${detail.remainingSpots === 1 ? "spot" : "spots"} left`
      : null;

  if (isClosingSoon) {
    return {
      kind: "closing_soon",
      tone: "amber",
      label: spotsLabel ? `Closing soon · ${spotsLabel}` : "Closing soon",
      spotsLabel,
      srLabel: spotsLabel
        ? `Closing soon: ${spotsLabel} remaining`
        : "Closing soon: registration closes shortly",
      isClosingSoon: true,
    };
  }

  if (spotsLabel) {
    return {
      kind: "limited",
      tone: "emerald",
      label: spotsLabel,
      spotsLabel,
      srLabel: `Open for registration: ${spotsLabel}`,
      isClosingSoon: false,
    };
  }

  return {
    kind: "open",
    tone: "emerald",
    label: "Open",
    spotsLabel: null,
    srLabel: detail.isFree
      ? "Open for registration (Free event)"
      : "Open for registration",
    isClosingSoon: false,
  };
}

function toDiscoveryEvent(event, now = new Date()) {
  const detail = getEventDetailState({ event, now });
  const eventType = resolveEventType(event);
  const category = resolveEventCategory(event);
  const format = resolveEventFormat(event);
  const formattedTime = resolveEventTime(event);
  const formattedDate = formatShortDate(detail.isoDate);
  const venueText = cleanOptionalText(event?.venue);
  const rawPrizeLabel = cleanOptionalText(event?.prize);
  const prizeLabel = rawPrizeLabel && /\bTBA\b/i.test(rawPrizeLabel)
    ? "Prize details to be announced"
    : rawPrizeLabel;
  const teamSizeLabel = cleanOptionalText(event?.teamSize);
  const expectationsText = cleanOptionalText(event?.expectations);
  const rulesText = cleanOptionalText(event?.rules);
  const perksText = cleanOptionalText(event?.perks);
  const contactInfoText = cleanOptionalText(event?.contactInfo);
  const parsedDeadline = event?.registrationDeadline
    ? new Date(event.registrationDeadline)
    : null;
  const registrationDeadlineIso =
    parsedDeadline && !Number.isNaN(parsedDeadline.getTime())
      ? parsedDeadline.toISOString()
      : null;

  const availability = resolveAvailabilityState(detail, event, now);
  const detailHref = detail.clubSlug
    ? `/events/${encodeURIComponent(detail.slug)}?club=${encodeURIComponent(detail.clubSlug)}`
    : `/events/${encodeURIComponent(detail.slug)}`;
  const clubHref = detail.clubSlug
    ? `/register/${encodeURIComponent(detail.clubSlug)}`
    : null;

  const hasPopularityData =
    typeof event?.approvedCount === "number" ||
    typeof event?.waitlistedCount === "number";
  const popularityScore = detail.approvedCount + detail.waitlistedCount;

  const rawDescription = cleanOptionalText(event?.description);

  const chapters = Array.isArray(event?.chapters) && event.chapters.length > 0
    ? event.chapters.map((c) => String(c).trim()).filter(Boolean)
    : detail.clubName
      ? [detail.clubName]
      : [];

  return {
    id: event?._id || detail.slug,
    name: detail.name,
    shortTitle: cleanOptionalText(event?.shortTitle) || detail.name,
    slug: detail.slug,
    clubName: detail.clubName,
    clubSlug: detail.clubSlug,
    clubHref: detail.clubSlug ? `/clubs/${encodeURIComponent(detail.clubSlug)}` : clubHref,
    chapters,
    eventType,
    category,
    format,
    description: rawDescription,
    hasDescription: Boolean(rawDescription),
    descriptionText: detail.descriptionText,
    isoDate: detail.isoDate,
    formattedDate,
    formattedTime,
    venue: venueText,
    venueLabel: detail.venueLabel,
    mapLink: cleanOptionalText(event?.mapLink),
    feeAmount: detail.feeAmount,
    isFree: detail.isFree,
    feeLabel: detail.feeLabel,
    prizeLabel,
    teamSizeLabel,
    eligibilityText: cleanOptionalText(event?.eligibility),
    requiredMaterialsText: cleanOptionalText(event?.requiredMaterials),
    rulesUrl: cleanOptionalText(event?.rulesUrl),
    bannerUrl: cleanOptionalText(event?.bannerUrl),
    bannerAlt: cleanOptionalText(event?.bannerAlt),
    registrationDeadlineIso,
    expectationsText,
    rulesText,
    perksText,
    contactInfoText,
    featured: Boolean(event?.featured),
    sortPriority:
      typeof event?.sortPriority === "number" ? event.sortPriority : 100,
    editionYear:
      typeof event?.editionYear === "number" ? event.editionYear : 2027,
    confirmationStatus: event?.confirmationStatus || "confirmed_2027",
    hasCapacityLimit: detail.hasCapacityLimit,
    capacity: detail.capacity,
    approvedCount: detail.approvedCount,
    waitlistedCount: detail.waitlistedCount,
    waitlistEnabled: detail.waitlistEnabled,
    remainingSpots: detail.remainingSpots,
    capacityPercentage: detail.capacityPercentage,
    registrationStatus: detail.registrationStatus,
    availability,
    canRegister: detail.canRegister,
    canJoinWaitlist: detail.canJoinWaitlist,
    ctaLabel: detail.ctaLabel,
    registerHref: detail.registerHref,
    detailHref,
    hasPopularityData,
    popularityScore,
  };
}

function getEventChapterOptions(events) {
  const chapters = new Set();
  for (const event of Array.isArray(events) ? events : []) {
    for (const chapter of Array.isArray(event?.chapters) ? event.chapters : []) {
      const label = String(chapter || "").trim();
      if (label) chapters.add(label);
    }
  }
  return Array.from(chapters).sort((a, b) => a.localeCompare(b));
}

function createDefaultFilters() {
  return {
    query: "",
    eventTypes: [],
    categories: [],
    formats: [],
    chapters: [],
    statuses: [],
    fee: "all",
    dateRange: "upcoming",
  };
}

function countActiveFilters(filters) {
  if (!filters) return 0;
  let count = 0;
  count += Array.isArray(filters.eventTypes) ? filters.eventTypes.length : 0;
  count += Array.isArray(filters.categories) ? filters.categories.length : 0;
  count += Array.isArray(filters.formats) ? filters.formats.length : 0;
  count += Array.isArray(filters.chapters) ? filters.chapters.length : 0;
  count += Array.isArray(filters.statuses) ? filters.statuses.length : 0;
  if (filters.fee && filters.fee !== "all") count += 1;
  if (filters.dateRange && filters.dateRange !== "upcoming") count += 1;
  return count;
}

function matchesDateFilter(isoDate, dateRange, now = new Date()) {
  if (!dateRange || dateRange === "upcoming") return true;
  if (!isoDate) return false;

  const eventDate = new Date(isoDate);
  if (Number.isNaN(eventDate.getTime())) return false;

  const ref = now instanceof Date ? now : new Date(now);
  const refTime = ref.getTime();
  const eventTime = eventDate.getTime();

  if (eventTime < refTime) return false;

  if (dateRange === "this_week") {
    const weekEnd = refTime + 7 * 24 * 60 * 60 * 1000;
    return eventTime <= weekEnd;
  }

  if (dateRange === "this_month") {
    return (
      eventDate.getFullYear() === ref.getFullYear() &&
      eventDate.getMonth() === ref.getMonth()
    );
  }

  return true;
}

function filterAndSortEvents(
  discoveryEvents,
  filters = createDefaultFilters(),
  sortBy = "recommended",
  now = new Date(),
) {
  const list = Array.isArray(discoveryEvents) ? discoveryEvents : [];
  const q =
    typeof filters.query === "string" ? filters.query.trim().toLowerCase() : "";
  const eventTypes = Array.isArray(filters.eventTypes)
    ? filters.eventTypes
    : [];
  const categories = Array.isArray(filters.categories)
    ? filters.categories
    : [];
  const formats = Array.isArray(filters.formats) ? filters.formats : [];
  const chapters = Array.isArray(filters.chapters) ? filters.chapters : [];
  const statuses = Array.isArray(filters.statuses) ? filters.statuses : [];
  const fee = filters.fee || "all";
  const dateRange = filters.dateRange || "upcoming";

  const filtered = list.filter((item) => {
    if (q) {
      const chapterText = Array.isArray(item.chapters)
        ? item.chapters.join(" ").toLowerCase()
        : "";
      const matchesQuery =
        item.name.toLowerCase().includes(q) ||
        item.clubName.toLowerCase().includes(q) ||
        chapterText.includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.eventType.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q)) ||
        (item.venue && item.venue.toLowerCase().includes(q));
      if (!matchesQuery) return false;
    }

    if (eventTypes.length > 0 && !eventTypes.includes(item.eventType)) {
      return false;
    }

    if (categories.length > 0 && !categories.includes(item.category)) {
      return false;
    }

    if (
      formats.length > 0 &&
      (!item.format || !formats.includes(item.format))
    ) {
      return false;
    }

    if (chapters.length > 0) {
      const itemChapters = Array.isArray(item.chapters) ? item.chapters : [];
      const matchesChapter = chapters.some((ch) =>
        itemChapters.some(
          (ic) =>
            ic.toLowerCase() === ch.toLowerCase() ||
            ic.toLowerCase().includes(ch.toLowerCase()),
        ) || item.clubName.toLowerCase().includes(ch.toLowerCase()),
      );
      if (!matchesChapter) return false;
    }

    if (statuses.length > 0) {
      const mappedStatus =
        item.registrationStatus === "opening_soon" ||
        item.registrationStatus === "draft"
          ? "opening_soon"
          : item.registrationStatus === "full"
            ? "full"
            : item.registrationStatus === "open"
              ? "open"
              : "closed";
      if (!statuses.includes(mappedStatus)) return false;
    }

    if (fee === "free" && !item.isFree) {
      return false;
    }

    if (fee === "paid" && item.isFree) {
      return false;
    }

    if (!matchesDateFilter(item.isoDate, dateRange, now)) {
      return false;
    }

    return true;
  });

  const sorted = [...filtered];
  const getDateScore = (item) => {
    if (!item.isoDate) return Number.MAX_SAFE_INTEGER;
    const ms = new Date(item.isoDate).getTime();
    return Number.isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
  };

  sorted.sort((a, b) => {
    if (sortBy === "soonest") {
      return getDateScore(a) - getDateScore(b);
    }

    if (sortBy === "price_asc") {
      if (a.feeAmount !== b.feeAmount) return a.feeAmount - b.feeAmount;
      return getDateScore(a) - getDateScore(b);
    }

    if (sortBy === "most_popular") {
      if (a.popularityScore !== b.popularityScore) {
        return b.popularityScore - a.popularityScore;
      }
      return getDateScore(a) - getDateScore(b);
    }

    if (sortBy === "newest") {
      return (b.sortPriority ?? 100) - (a.sortPriority ?? 100);
    }

    // "recommended": registerable open events first, then waitlist, then draft/opening soon, then closed;
    // within same tier, featured/priority, then date/popularity.
    const tier = (ev) =>
      ev.canRegister
        ? 0
        : ev.canJoinWaitlist
          ? 1
          : ev.availability?.kind === "draft"
            ? 2
            : 3;
    const tierDiff = tier(a) - tier(b);
    if (tierDiff !== 0) return tierDiff;

    if (Boolean(a.featured) !== Boolean(b.featured)) {
      return a.featured ? -1 : 1;
    }

    const dateDiff = getDateScore(a) - getDateScore(b);
    if (dateDiff !== 0) return dateDiff;

    const prioDiff = (a.sortPriority ?? 100) - (b.sortPriority ?? 100);
    if (prioDiff !== 0) return prioDiff;

    return b.popularityScore - a.popularityScore;
  });

  return sorted;
}

function hasRegistrationPopularityData(events) {
  return (
    Array.isArray(events) &&
    events.some(
      (ev) =>
        typeof ev?.approvedCount === "number" ||
        typeof ev?.waitlistedCount === "number",
    )
  );
}

module.exports = {
  EVENT_TYPES,
  EVENT_CATEGORIES,
  EVENT_FORMATS,
  STATUS_FILTERS,
  FEE_FILTERS,
  DATE_FILTERS,
  SORT_OPTIONS,
  resolveEventType,
  resolveEventCategory,
  resolveEventFormat,
  resolveEventTime,
  formatShortDate,
  resolveAvailabilityState,
  toDiscoveryEvent,
  getEventChapterOptions,
  createDefaultFilters,
  countActiveFilters,
  matchesDateFilter,
  filterAndSortEvents,
  hasRegistrationPopularityData,
};
