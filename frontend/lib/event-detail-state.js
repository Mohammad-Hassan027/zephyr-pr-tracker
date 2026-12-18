/**
 * Pure view-model helper for public event detail pages (/events/[slug]).
 * Kept framework-agnostic so both EventDetailView.tsx and Node tests can execute it.
 */

const { normalizeReferralCode } = require("./register-form-state.js");

function isEventDateExpired(date, now = new Date()) {
  if (!date) return true;
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return true;
  const refTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return parsed.getTime() <= refTime;
}

function getEventDetailState({
  event,
  referralCode = "",
  clubSlugFallback = "",
  now = new Date(),
}) {
  if (!event) {
    return {
      found: false,
      name: "",
      slug: "",
      clubName: "",
      clubSlug: clubSlugFallback || "",
      hasValidDate: false,
      isoDate: null,
      venueLabel: "Venue to be announced",
      feeAmount: 0,
      isFree: true,
      feeLabel: "Free",
      hasCapacityLimit: false,
      capacity: null,
      approvedCount: 0,
      waitlistedCount: 0,
      waitlistEnabled: false,
      remainingSpots: null,
      capacityPercentage: 0,
      capacityLabel: "Unlimited",
      hasDescription: false,
      hasVenue: false,
      descriptionText: "No description provided for this event.",
      prizeLabel: null,
      teamSizeLabel: null,
      registrationDeadlineIso: null,
      expectationsText: null,
      rulesText: null,
      perksText: null,
      contactInfoText: null,
      registrationStatus: "closed",
      registrationStatusLabel: "Registration Closed",
      registrationStatusDescription: "This event could not be found.",
      canRegister: false,
      canJoinWaitlist: false,
      ctaLabel: "Registration Closed",
      preservedReferralCode: normalizeReferralCode(referralCode),
      registerHref: "/clubs",
    };
  }

  const clubObj =
    event.club && typeof event.club === "object" ? event.club : null;
  const clubName =
    typeof clubObj?.name === "string" ? clubObj.name.trim() : "";
  const clubSlug =
    (typeof clubObj?.slug === "string" ? clubObj.slug.trim() : "") ||
    (typeof clubSlugFallback === "string" ? clubSlugFallback.trim() : "");

  const parsedDate = event.date ? new Date(event.date) : null;
  const hasValidDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()));
  const isoDate = hasValidDate && parsedDate ? parsedDate.toISOString() : null;

  const venueLabel =
    typeof event.venue === "string" && event.venue.trim()
      ? event.venue.trim()
      : "Venue to be announced";

  const rawFee = Number(event.fee ?? 0);
  const feeAmount = Number.isFinite(rawFee) && rawFee > 0 ? rawFee : 0;
  const isFree = feeAmount === 0;
  const feeLabel = isFree ? "Free" : `₹${feeAmount}`;

  const hasCapacityLimit =
    event.capacity !== null &&
    event.capacity !== undefined &&
    Number.isFinite(Number(event.capacity));
  const capacity = hasCapacityLimit ? Math.max(0, Number(event.capacity)) : null;
  const approvedCount = Math.max(0, Number(event.approvedCount ?? 0) || 0);
  const waitlistedCount = Math.max(0, Number(event.waitlistedCount ?? 0) || 0);
  const waitlistEnabled = event.waitlistEnabled !== false;
  const remainingSpots =
    hasCapacityLimit && capacity !== null
      ? Math.max(0, capacity - approvedCount)
      : null;
  const capacityPercentage =
    hasCapacityLimit && capacity !== null && capacity > 0
      ? Math.min(100, Math.round((approvedCount / capacity) * 100))
      : hasCapacityLimit && capacity === 0
        ? 100
        : 0;
  const isFull = Boolean(
    hasCapacityLimit && capacity !== null && approvedCount >= capacity,
  );

  let capacityLabel = "Unlimited";
  if (hasCapacityLimit && capacity !== null) {
    capacityLabel =
      remainingSpots === 0
        ? `${approvedCount} / ${capacity} spots filled (Full)`
        : `${remainingSpots} of ${capacity} spots remaining`;
  }

  const rawDescription =
    typeof event.description === "string" && event.description.trim()
      ? event.description.trim()
      : "";
  const hasDescription = Boolean(rawDescription);
  const descriptionText =
    rawDescription || "No description provided for this event.";
  const hasVenue = Boolean(
    typeof event.venue === "string" && event.venue.trim(),
  );
  const cleanOpt = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const prizeLabel = cleanOpt(event.prize);
  const teamSizeLabel = cleanOpt(event.teamSize);
  const expectationsText = cleanOpt(event.expectations);
  const rulesText = cleanOpt(event.rules);
  const perksText = cleanOpt(event.perks);
  const contactInfoText = cleanOpt(event.contactInfo);
  const parsedDeadline = event.registrationDeadline
    ? new Date(event.registrationDeadline)
    : null;
  const registrationDeadlineIso =
    parsedDeadline && !Number.isNaN(parsedDeadline.getTime())
      ? parsedDeadline.toISOString()
      : null;

  const lifecycleStatus = event.status || "open";
  let registrationStatus;
  if (lifecycleStatus === "draft") {
    registrationStatus = "draft";
  } else if (lifecycleStatus === "closed") {
    registrationStatus = "closed";
  } else if (lifecycleStatus === "completed") {
    registrationStatus = "completed";
  } else if (isEventDateExpired(event.date, now)) {
    registrationStatus = "expired";
  } else if (isFull) {
    registrationStatus = "full";
  } else {
    registrationStatus = "open";
  }

  let registrationStatusLabel = "Registration Open";
  let registrationStatusDescription =
    "Spots are open. Submit your participant details and payment verification proof to reserve your seat.";
  let ctaLabel = "Register now";

  if (registrationStatus === "full") {
    registrationStatusLabel = "Capacity Full";
    registrationStatusDescription = waitlistEnabled
      ? "All confirmed seats are currently filled. You can join the waitlist and be promoted automatically if a spot opens."
      : "All available spots for this event have been filled.";
    ctaLabel = waitlistEnabled ? "Join Waitlist" : "Registration Full";
  } else if (registrationStatus === "closed") {
    registrationStatusLabel = "Registration Closed";
    registrationStatusDescription =
      "Registration for this event has been closed by the organizing club.";
    ctaLabel = "Registration Closed";
  } else if (registrationStatus === "completed") {
    registrationStatusLabel = "Event Completed";
    registrationStatusDescription = "This event has already concluded.";
    ctaLabel = "Registration Closed";
  } else if (registrationStatus === "expired") {
    registrationStatusLabel = "Registration Closed";
    registrationStatusDescription =
      "The scheduled date for this event has passed.";
    ctaLabel = "Registration Closed";
  } else if (registrationStatus === "draft") {
    registrationStatusLabel = "Not Yet Open";
    registrationStatusDescription =
      "Registration for this event is not open yet.";
    ctaLabel = "Not Yet Open";
  }

  const canRegister = registrationStatus === "open";
  const canJoinWaitlist = registrationStatus === "full" && waitlistEnabled;
  const preservedReferralCode = normalizeReferralCode(referralCode);

  const registerParams = new URLSearchParams();
  if (event.slug) registerParams.set("event", event.slug);
  if (preservedReferralCode) registerParams.set("ref", preservedReferralCode);
  if (canJoinWaitlist) registerParams.set("waitlist", "1");
  const queryStr = registerParams.toString();

  const registerHref = clubSlug
    ? `/register/${encodeURIComponent(clubSlug)}${queryStr ? `?${queryStr}` : ""}`
    : `/register${queryStr ? `?${queryStr}` : ""}`;

  return {
    found: true,
    name: event.name || "",
    slug: event.slug || "",
    clubName,
    clubSlug,
    hasValidDate,
    isoDate,
    venueLabel,
    feeAmount,
    isFree,
    feeLabel,
    hasCapacityLimit,
    capacity,
    approvedCount,
    waitlistedCount,
    waitlistEnabled,
    remainingSpots,
    capacityPercentage,
    capacityLabel,
    hasDescription,
    hasVenue,
    descriptionText,
    prizeLabel,
    teamSizeLabel,
    registrationDeadlineIso,
    expectationsText,
    rulesText,
    perksText,
    contactInfoText,
    registrationStatus,
    registrationStatusLabel,
    registrationStatusDescription,
    canRegister,
    canJoinWaitlist,
    ctaLabel,
    preservedReferralCode,
    registerHref,
  };
}

module.exports = {
  getEventDetailState,
};
