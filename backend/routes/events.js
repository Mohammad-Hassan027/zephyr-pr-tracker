import { Router } from "express";
import Event from "../models/Event.js";
import Club from "../models/Club.js";
import SiteConfig from "../models/SiteConfig.js";
import { requireClub } from "../utils/auth.js";
import { optionalAuthenticate } from "../middleware/authenticate.js";
import { withTransaction } from "../utils/transaction.js";
import registrationReviewService from "../services/registrations/registration-review.service.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from "../utils/errors.js";
import {
  isEventPubliclyVisible,
  isEventRegistrationOpen,
  isEventExpired,
  getEventRegistrationStatus,
  getWaitlistPromotionRejectionReason,
} from "../utils/event-lifecycle.js";

const router = Router();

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
const EVENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseOptionalDate(value, fieldName) {
  if (value === undefined || value === null || value === "") return null;
  const isSupportedInput =
    value instanceof Date || typeof value === "string" || typeof value === "number";
  let parsed = null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    // Canonical date-only semantics: the whole UTC day, never its midnight.
    parsed = new Date(`${value.trim()}T23:59:59.999Z`);
  } else {
    parsed = isSupportedInput ? new Date(value) : null;
  }
  if (!parsed || Number.isNaN(parsed.getTime())) {
    throw new BadRequestError(`${fieldName} must be a valid date`);
  }
  return parsed;
}

function parseFee(value) {
  if (value === undefined || value === null || value === "") return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new BadRequestError("Fee must be a non-negative number");
  }
  return parsed;
}

function normalizeEventOption(value, allowedValues, fieldName) {
  if (value === undefined || value === null || String(value).trim() === "") return "";
  const normalized = String(value).trim().toLowerCase();
  const canonical = allowedValues.find((option) => option.toLowerCase() === normalized);
  if (!canonical) {
    throw new BadRequestError(`Invalid ${fieldName}. Allowed: ${allowedValues.join(", ")}`);
  }
  return canonical;
}

function validateEventSchedule({
  status,
  date,
  registrationOpensAt,
  registrationDeadline,
  enforceOpenFutureDate = true,
}) {
  if (
    registrationOpensAt &&
    registrationDeadline &&
    registrationOpensAt.getTime() > registrationDeadline.getTime()
  ) {
    throw new BadRequestError(
      "Registration opening must be on or before the registration deadline",
    );
  }
  if (date && registrationOpensAt && registrationOpensAt.getTime() >= date.getTime()) {
    throw new BadRequestError(
      "Registration opening must be before the event date",
    );
  }
  if (date && registrationDeadline && registrationDeadline > date) {
    throw new BadRequestError("Registration deadline must be on or before the event date");
  }
  if (enforceOpenFutureDate && status === "open") {
    const now = Date.now();
    if (!date || date.getTime() <= now) {
      throw new BadRequestError("Open events require a future event date");
    }
    if (registrationDeadline && registrationDeadline.getTime() <= now) {
      throw new BadRequestError("Open events require a future registration deadline");
    }
  }
}

function parseCapacityInput(rawCapacity) {
  if (rawCapacity === undefined) return undefined;
  if (rawCapacity === null || rawCapacity === "") return null;
  const num = Number(rawCapacity);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
    throw new BadRequestError(
      "Capacity must be a non-negative integer or null for unlimited",
    );
  }
  return num;
}

function formatEventResponse(eventDoc, { includeCapacityHistory = false } = {}) {
  const obj = typeof eventDoc.toObject === "function" ? eventDoc.toObject() : { ...eventDoc };
  if (obj.club && typeof obj.club === "object" && obj.club._id) {
    obj.club = {
      _id: obj.club._id,
      name: obj.club.name,
      slug: obj.club.slug,
    };
  }
  if (!includeCapacityHistory) {
    delete obj.capacityHistory;
  }
  const {
    registrationStatus,
    remainingCapacity,
    waitlistedCount,
    waitlistEnabled,
    isFull,
  } = getEventRegistrationStatus(obj);
  return {
    ...obj,
    registrationStatus,
    remainingCapacity,
    waitlistedCount,
    waitlistEnabled,
    isFull,
  };
}

/**
 * Returns true when the caller may see club-scoped management data
 * (capacity history, audit detail) for the given club.
 * Platform admins may see every club; club and PR identities only their own.
 */
function canAccessClubScope(auth, clubId) {
  if (!auth) return false;
  if (auth.role === "platform_admin") return true;
  if (!auth.clubId || !clubId) return false;
  return String(auth.clubId) === String(clubId);
}

// GET /api/events - list events
// Public requests: strictly open, non-expired, dated, non-demo events.
// Authenticated club/admin requests: full lifecycle management view.
router.get("/", optionalAuthenticate, async (req, res, next) => {
  try {
    const isAuthenticated = Boolean(req.auth?.clubId || req.auth?.role === "platform_admin");
    const now = new Date();
    const filter = {};

    if (req.query.club) {
      const clubSlug = String(req.query.club).trim().toLowerCase();
      const clubFilter = { slug: clubSlug };
      if (!isAuthenticated) {
        clubFilter.status = "approved";
        clubFilter.published = { $ne: false };
        clubFilter.archived = { $ne: true };
      }
      const club = await Club.findOne(clubFilter);
      if (!club) return res.json([]);
      if (
        isAuthenticated &&
        !canAccessClubScope(req.auth, club._id)
      ) {
        throw new NotFoundError("Club not found");
      }
      filter.club = club._id;
    } else if (req.auth?.clubId) {
      filter.club = req.auth.clubId;
    }

    if (!isAuthenticated) {
      // Public view enforcement:
      // 1. Exclude draft, closed, completed
      const siteConfig = await SiteConfig.findOne({ key: "zephyr-active" })
        .select("published.edition.year")
        .lean();
      filter.status = "open";
      filter.published = { $ne: false };
      filter.archived = { $ne: true };
      filter.editionYear = Number(siteConfig?.published?.edition?.year) || 2027;
      // 2. Exclude missing or past dates
      filter.date = { $exists: true, $ne: null, $gt: now };
    } else {
      // Authenticated management view:
      if (req.query.status) {
        const queryStatus = String(req.query.status).trim().toLowerCase();
        if (["draft", "open", "closed", "completed"].includes(queryStatus)) {
          filter.status = queryStatus;
        }
      }
      if (req.query.includeExpired === "false") {
        filter.date = { $gt: now };
      }
    }

    const events = await Event.find(filter)
      .populate("club", "name slug status published archived")
      .sort({ date: 1 });

    const visibleEvents = !isAuthenticated
      ? events.filter(
          (ev) =>
            ev.club &&
            ev.club.status === "approved" &&
            ev.club.published !== false &&
            ev.club.archived !== true &&
            ev.club.slug !== "t" &&
            !String(ev.club.slug || "").toLowerCase().startsWith("presentation-") &&
            !String(ev.slug || "").toLowerCase().startsWith("browser-verification") &&
            !String(ev.slug || "").toLowerCase().startsWith("presentation-") &&
            !String(ev.name || "").toLowerCase().includes("browser verification") &&
            isEventPubliclyVisible(ev, now),
        )
      : events;

    res.json(
      visibleEvents.map((ev) =>
        formatEventResponse(ev, {
          includeCapacityHistory: canAccessClubScope(
            req.auth,
            ev.club?._id || ev.club,
          ),
        }),
      ),
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/events/:slug - single event by slug
router.get("/:slug", optionalAuthenticate, async (req, res, next) => {
  try {
    const isAuthenticated = Boolean(req.auth?.clubId || req.auth?.role === "platform_admin");
    const filter = { slug: String(req.params.slug).trim().toLowerCase() };

    if (req.query.club) {
      const clubSlug = String(req.query.club).trim().toLowerCase();
      const clubFilter = { slug: clubSlug };
      if (!isAuthenticated) {
        clubFilter.status = "approved";
        clubFilter.published = { $ne: false };
        clubFilter.archived = { $ne: true };
      }
      const club = await Club.findOne(clubFilter);
      if (!club) throw new NotFoundError("Event not found");
      if (
        isAuthenticated &&
        !canAccessClubScope(req.auth, club._id)
      ) {
        throw new NotFoundError("Event not found");
      }
      filter.club = club._id;
    } else if (req.auth?.clubId) {
      filter.club = req.auth.clubId;
    }

    if (!isAuthenticated) {
      const siteConfig = await SiteConfig.findOne({ key: "zephyr-active" })
        .select("published.edition.year")
        .lean();
      filter.editionYear =
        Number(siteConfig?.published?.edition?.year) || 2027;
    }

    const candidates = await Event.find(filter)
      .populate("club", "name slug status published archived")
      .sort({ date: 1 });

    const now = new Date();
    const event = isAuthenticated
      ? candidates[0]
      : candidates.find(
          (ev) =>
            ev.club &&
            ev.club.status === "approved" &&
            ev.club.published !== false &&
            ev.club.archived !== true &&
            ev.published !== false &&
            ev.archived !== true &&
            ev.club.slug !== "t" &&
            !String(ev.club.slug || "").toLowerCase().startsWith("presentation-") &&
            isEventPubliclyVisible(ev, now),
        );

    if (!event) throw new NotFoundError("Event not found");

    res.json(formatEventResponse(event, {
      includeCapacityHistory: canAccessClubScope(
        req.auth,
        event.club?._id || event.club,
      ),
    }));
  } catch (err) {
    next(err);
  }
});

// POST /api/events - create event (club admin required)
router.post("/", requireClub, async (req, res, next) => {
  try {
    const {
      name,
      slug,
      shortTitle,
      description,
      venue,
      mapLink,
      fee,
      date,
      capacity,
      status,
      waitlistEnabled,
      eventType,
      category,
      format,
      chapters,
      prize,
      teamSize,
      eligibility,
      requiredMaterials,
      rulesUrl,
      bannerUrl,
      bannerAlt,
      registrationOpensAt,
      registrationDeadline,
      expectations,
      rules,
      perks,
      contactInfo,
      featured,
      sortPriority,
      editionYear,
    } = req.body;
    if (!String(name ?? "").trim() || !String(slug ?? "").trim()) {
      throw new BadRequestError("Name and slug are required");
    }

    const normalizedSlug = String(slug).trim().toLowerCase();
    if (!EVENT_SLUG_PATTERN.test(normalizedSlug)) {
      throw new BadRequestError("Slug must contain lowercase letters, numbers, and single hyphens only");
    }

    const clubId = req.auth.clubId;
    if (!clubId) {
      throw new ForbiddenError("Club association required");
    }

    let initialStatus = "open";
    if (status) {
      const normStatus = String(status).trim().toLowerCase();
      if (!["draft", "open", "closed", "completed"].includes(normStatus)) {
        throw new BadRequestError("Invalid status. Allowed: draft, open, closed, completed");
      }
      initialStatus = normStatus;
    }

    const parsedCapacity =
      capacity === undefined ? null : parseCapacityInput(capacity);
    const parsedFee = parseFee(fee);
    const parsedDate = parseOptionalDate(date, "Date");
    const parsedOpensAt = parseOptionalDate(registrationOpensAt, "Registration open date");
    const parsedDeadline = parseOptionalDate(registrationDeadline, "Registration deadline");
    const normalizedEventType = normalizeEventOption(eventType, EVENT_TYPES, "event type");
    const normalizedCategory = normalizeEventOption(category, EVENT_CATEGORIES, "category");
    const normalizedFormat = normalizeEventOption(format, EVENT_FORMATS, "format");
    validateEventSchedule({
      status: initialStatus,
      date: parsedDate,
      registrationOpensAt: parsedOpensAt,
      registrationDeadline: parsedDeadline,
    });

    const normalizedChapters = Array.isArray(chapters)
      ? chapters.map((c) => String(c).trim()).filter(Boolean)
      : [];

    const event = await Event.create({
      name: String(name).trim(),
      slug: normalizedSlug,
      shortTitle: shortTitle ? String(shortTitle).trim() : "",
      description: description ? String(description).trim() : "",
      venue: venue ? String(venue).trim() : "",
      mapLink: mapLink ? String(mapLink).trim() : "",
      fee: parsedFee,
      date: parsedDate || undefined,
      eventType: normalizedEventType,
      category: normalizedCategory,
      format: normalizedFormat,
      chapters: normalizedChapters,
      prize: prize ? String(prize).trim() : "",
      teamSize: teamSize ? String(teamSize).trim() : "",
      eligibility: eligibility ? String(eligibility).trim() : "",
      requiredMaterials: requiredMaterials ? String(requiredMaterials).trim() : "",
      rulesUrl: rulesUrl ? String(rulesUrl).trim() : "",
      bannerUrl: bannerUrl ? String(bannerUrl).trim() : "",
      bannerAlt: bannerAlt ? String(bannerAlt).trim() : "",
      registrationOpensAt: parsedOpensAt,
      registrationDeadline: parsedDeadline,
      expectations: expectations ? String(expectations).trim() : "",
      rules: rules ? String(rules).trim() : "",
      perks: perks ? String(perks).trim() : "",
      contactInfo: contactInfo ? String(contactInfo).trim() : "",
      featured: Boolean(featured),
      sortPriority: Number.isFinite(Number(sortPriority)) ? Number(sortPriority) : 100,
      editionYear: Number.isFinite(Number(editionYear)) ? Number(editionYear) : 2027,
      capacity: parsedCapacity,
      waitlistEnabled: waitlistEnabled === undefined ? true : Boolean(waitlistEnabled),
      capacityHistory: [
        {
          action: "capacity_created",
          previousCapacity: null,
          newCapacity: parsedCapacity,
          approvedCountAtChange: 0,
          reason: "Initial event capacity configuration",
          performedBy: req.auth.clubSlug || String(clubId),
          isOverride: false,
          timestamp: new Date(),
        },
      ],
      status: initialStatus,
      club: clubId,
    });
    res.status(201).json(formatEventResponse(event, { includeCapacityHistory: true }));
  } catch (err) {
    if (err.code === 11000) {
      return next(new ConflictError("An event with this slug already exists in your club"));
    }
    next(err);
  }
});

// PUT /api/events/:id - update event (club admin required)
router.put("/:id", requireClub, async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      name,
      slug,
      shortTitle,
      description,
      venue,
      mapLink,
      fee,
      date,
      capacity,
      status,
      waitlistEnabled,
      capacityOverride,
      capacityReason,
      eventType,
      category,
      format,
      chapters,
      prize,
      teamSize,
      eligibility,
      requiredMaterials,
      rulesUrl,
      bannerUrl,
      bannerAlt,
      registrationOpensAt,
      registrationDeadline,
      expectations,
      rules,
      perks,
      contactInfo,
      featured,
      sortPriority,
      editionYear,
    } = req.body;

    const outcome = await withTransaction(async (session) => {
      const event = await Event.findOne({ _id: id, club: req.auth.clubId }).session(
        session,
      );
      if (!event) {
        throw new NotFoundError("Event not found");
      }

      const previousStatus = event.status;
      let capacityIncreased = false;

      const nextName = name ? String(name).trim() : event.name;
      const normalizedSlug = slug === undefined
        ? event.slug
        : String(slug ?? "").trim().toLowerCase();
      if (!EVENT_SLUG_PATTERN.test(normalizedSlug)) {
        throw new BadRequestError("Slug must contain lowercase letters, numbers, and single hyphens only");
      }
      const nextDate = date === undefined ? event.date || null : parseOptionalDate(date, "Date");
      const nextOpensAt = registrationOpensAt === undefined
        ? event.registrationOpensAt || null
        : parseOptionalDate(registrationOpensAt, "Registration open date");
      const nextDeadline = registrationDeadline === undefined
        ? event.registrationDeadline || null
        : parseOptionalDate(registrationDeadline, "Registration deadline");
      const nextStatus = status === undefined
        ? event.status
        : String(status).trim().toLowerCase();
      if (!["draft", "open", "closed", "completed"].includes(nextStatus)) {
        throw new BadRequestError("Invalid status. Allowed: draft, open, closed, completed");
      }
      validateEventSchedule({
        status: nextStatus,
        date: nextDate,
        registrationOpensAt: nextOpensAt,
        registrationDeadline: nextDeadline,
        enforceOpenFutureDate:
          status !== undefined ||
          date !== undefined ||
          registrationDeadline !== undefined ||
          registrationOpensAt !== undefined,
      });

      if (name) event.name = nextName;
      if (slug !== undefined) event.slug = normalizedSlug;
      if (shortTitle !== undefined) event.shortTitle = String(shortTitle).trim();
      if (description !== undefined) event.description = String(description).trim();
      if (venue !== undefined) event.venue = String(venue).trim();
      if (mapLink !== undefined) event.mapLink = String(mapLink).trim();
      if (fee !== undefined) event.fee = parseFee(fee);
      if (date !== undefined) event.date = nextDate || undefined;
      if (waitlistEnabled !== undefined) event.waitlistEnabled = Boolean(waitlistEnabled);
      if (eventType !== undefined) event.eventType = normalizeEventOption(eventType, EVENT_TYPES, "event type");
      if (category !== undefined) event.category = normalizeEventOption(category, EVENT_CATEGORIES, "category");
      if (format !== undefined) event.format = normalizeEventOption(format, EVENT_FORMATS, "format");
      if (Array.isArray(chapters)) {
        event.chapters = chapters.map((c) => String(c).trim()).filter(Boolean);
      }
      if (prize !== undefined) event.prize = String(prize).trim();
      if (teamSize !== undefined) event.teamSize = String(teamSize).trim();
      if (eligibility !== undefined) event.eligibility = String(eligibility).trim();
      if (requiredMaterials !== undefined) event.requiredMaterials = String(requiredMaterials).trim();
      if (rulesUrl !== undefined) event.rulesUrl = String(rulesUrl).trim();
      if (bannerUrl !== undefined) event.bannerUrl = String(bannerUrl).trim();
      if (bannerAlt !== undefined) event.bannerAlt = String(bannerAlt).trim();
      if (registrationOpensAt !== undefined) {
        event.registrationOpensAt = nextOpensAt;
      }
      if (registrationDeadline !== undefined) {
        event.registrationDeadline = nextDeadline;
      }
      if (expectations !== undefined) event.expectations = String(expectations).trim();
      if (rules !== undefined) event.rules = String(rules).trim();
      if (perks !== undefined) event.perks = String(perks).trim();
      if (contactInfo !== undefined) event.contactInfo = String(contactInfo).trim();
      if (featured !== undefined) event.featured = Boolean(featured);
      if (sortPriority !== undefined && Number.isFinite(Number(sortPriority))) {
        event.sortPriority = Number(sortPriority);
      }
      if (editionYear !== undefined && Number.isFinite(Number(editionYear))) {
        event.editionYear = Number(editionYear);
      }

      if (capacity !== undefined) {
        const parsedCapacity = parseCapacityInput(capacity);
        const previousCapacity = event.capacity ?? null;
        if (parsedCapacity !== previousCapacity) {
          const isBelowApproved =
            parsedCapacity !== null && event.approvedCount > parsedCapacity;
          if (isBelowApproved && !capacityOverride) {
            throw new ConflictError(
              `Cannot reduce capacity to ${parsedCapacity} below ${event.approvedCount} approved registrations without an admin capacity override`,
              {
                code: "CAPACITY_BELOW_APPROVED",
                approvedCount: event.approvedCount,
                requestedCapacity: parsedCapacity,
              },
            );
          }
          const trimmedReason =
            typeof capacityReason === "string" && capacityReason.trim()
              ? capacityReason.trim()
              : "Updated via event settings";
          if (isBelowApproved && (!capacityReason || !String(capacityReason).trim())) {
            throw new BadRequestError(
              "An override reason is required when setting capacity below approved attendees",
            );
          }
          capacityIncreased =
            previousCapacity !== null &&
            (parsedCapacity === null || parsedCapacity > previousCapacity);
          event.capacity = parsedCapacity;
          if (!Array.isArray(event.capacityHistory)) {
            event.capacityHistory = [];
          }
          event.capacityHistory.push({
            action: capacityOverride || isBelowApproved ? "capacity_override" : "capacity_updated",
            previousCapacity,
            newCapacity: parsedCapacity,
            approvedCountAtChange: event.approvedCount,
            reason: trimmedReason,
            performedBy: req.auth.clubSlug || String(req.auth.clubId),
            isOverride: Boolean(capacityOverride || isBelowApproved),
            timestamp: new Date(),
          });
          if (capacityOverride || isBelowApproved) {
            event.$locals = { ...(event.$locals || {}), allowCapacityOverride: true };
          }
        }
      }

      if (status !== undefined) {
        event.status = nextStatus;
      }

      await event.save({ session });

      const reopened =
        status !== undefined && nextStatus === "open" && previousStatus !== "open";
      let promotedRegistrations = [];
      const hasOpenSeats =
        event.capacity === null ||
        event.capacity === undefined ||
        event.approvedCount < event.capacity;

      if (
        (capacityIncreased || reopened) &&
        !getWaitlistPromotionRejectionReason(event) &&
        hasOpenSeats &&
        (event.waitlistedCount ?? 0) > 0
      ) {
        const maxPromotions =
          event.capacity === null || event.capacity === undefined
            ? 100
            : Math.max(0, event.capacity - event.approvedCount);
        promotedRegistrations =
          await registrationReviewService.promoteWaitlistSlots(event._id, {
            maxPromotions,
            session,
            performedBy:
              req.auth.clubSlug || String(req.auth.clubId) || "club_admin",
          });
      }

      return { event, promotedRegistrations };
    });

    if (outcome.promotedRegistrations.length > 0) {
      await registrationReviewService.notifyPromotedRegistrations(
        outcome.promotedRegistrations,
      );
    }

    return res.json({
      ...formatEventResponse(outcome.event, { includeCapacityHistory: true }),
      promotedCount: outcome.promotedRegistrations.length,
      promotedRegistrations: outcome.promotedRegistrations.map((p) => ({
        id: p.id,
        studentName: p.studentName,
        studentEmail: p.studentEmail,
        status: p.status,
        regNo: p.regNo || null,
      })),
    });
  } catch (err) {
    if (err.code === 11000) {
      return next(new ConflictError("An event with this slug already exists in your club"));
    }
    next(err);
  }
});

// PATCH /api/events/:id/capacity - admin capacity override with required audit history & optional waitlist promotion
router.patch("/:id/capacity", requireClub, async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      capacity,
      reason,
      override = true,
      promoteWaitlist = true,
      waitlistEnabled,
    } = req.body || {};

    const trimmedReason = typeof reason === "string" ? reason.trim() : "";
    if (!trimmedReason) {
      throw new BadRequestError("An audit reason is required for capacity override");
    }

    if (capacity === undefined && waitlistEnabled === undefined) {
      throw new BadRequestError("capacity or waitlistEnabled must be provided");
    }

    const parsedCapacity =
      capacity === undefined ? undefined : parseCapacityInput(capacity);

    const outcome = await withTransaction(async (session) => {
      const event = await Event.findOne({ _id: id, club: req.auth.clubId }).session(
        session,
      );
      if (!event) {
        throw new NotFoundError("Event not found");
      }

      const previousCapacity = event.capacity ?? null;
      const nextCapacity =
        parsedCapacity === undefined ? previousCapacity : parsedCapacity;

      if (waitlistEnabled !== undefined) {
        event.waitlistEnabled = Boolean(waitlistEnabled);
      }

      const isDownwardOverride =
        nextCapacity !== null && event.approvedCount > nextCapacity;
      const isOverrideAction = Boolean(override || isDownwardOverride);

      event.capacity = nextCapacity;
      event.$locals = { ...(event.$locals || {}), allowCapacityOverride: true };

      if (!Array.isArray(event.capacityHistory)) {
        event.capacityHistory = [];
      }

      const actor = req.auth.clubSlug || String(req.auth.clubId) || "club_admin";
      event.capacityHistory.push({
        action: isOverrideAction ? "capacity_override" : "capacity_updated",
        previousCapacity,
        newCapacity: nextCapacity,
        approvedCountAtChange: event.approvedCount,
        reason: trimmedReason,
        performedBy: actor,
        isOverride: isOverrideAction,
        timestamp: new Date(),
      });

      await event.save({ session });

      let promotedRegistrations = [];
      const hasOpenSeats =
        nextCapacity === null || nextCapacity > event.approvedCount;
      if (
        promoteWaitlist !== false &&
        !getWaitlistPromotionRejectionReason(event) &&
        hasOpenSeats &&
        (event.waitlistedCount ?? 0) > 0
      ) {
        const maxPromotions =
          nextCapacity === null
            ? 100
            : Math.max(0, nextCapacity - event.approvedCount);
        promotedRegistrations =
          await registrationReviewService.promoteWaitlistSlots(event._id, {
            maxPromotions,
            session,
            performedBy: actor,
          });
      }

      const refreshed = await Event.findById(event._id).session(session);
      return {
        event: refreshed || event,
        promotedRegistrations,
      };
    });

    if (outcome.promotedRegistrations.length > 0) {
      await registrationReviewService.notifyPromotedRegistrations(
        outcome.promotedRegistrations,
      );
    }

    return res.json({
      ok: true,
      message: "Event capacity updated successfully",
      event: formatEventResponse(outcome.event, {
        includeCapacityHistory: true,
      }),
      promotedCount: outcome.promotedRegistrations.length,
      promotedRegistrations: outcome.promotedRegistrations.map((p) => ({
        id: p.id,
        studentName: p.studentName,
        studentEmail: p.studentEmail,
        status: p.status,
        regNo: p.regNo || null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/events/:id/capacity-history - admin capacity override audit history
router.get("/:id/capacity-history", requireClub, async (req, res, next) => {
  try {
    const event = await Event.findOne({
      _id: req.params.id,
      club: req.auth.clubId,
    }).lean();
    if (!event) {
      throw new NotFoundError("Event not found");
    }

    const statusInfo = getEventRegistrationStatus(event);
    const history = Array.isArray(event.capacityHistory)
      ? [...event.capacityHistory].sort(
          (a, b) =>
            new Date(b.timestamp || 0).getTime() -
            new Date(a.timestamp || 0).getTime(),
        )
      : [];

    return res.json({
      eventId: event._id,
      name: event.name,
      slug: event.slug,
      ...statusInfo,
      capacityHistory: history,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/events/:id/status - update event lifecycle status (club admin required)
router.patch("/:id/status", requireClub, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!status) {
      throw new BadRequestError("Status is required");
    }
    const normStatus = String(status).trim().toLowerCase();
    if (!["draft", "open", "closed", "completed"].includes(normStatus)) {
      throw new BadRequestError("Invalid status. Allowed: draft, open, closed, completed");
    }

    const event = await Event.findOne({ _id: id, club: req.auth.clubId });
    if (!event) {
      throw new NotFoundError("Event not found");
    }

    event.status = normStatus;
    await event.save();
    return res.json(event);
  } catch (err) {
    next(err);
  }
});

// POST /api/events/:id/close - close event registrations (club admin required)
router.post("/:id/close", requireClub, async (req, res, next) => {
  try {
    const { id } = req.params;
    const event = await Event.findOne({ _id: id, club: req.auth.clubId });
    if (!event) throw new NotFoundError("Event not found");

    event.status = "closed";
    await event.save();
    return res.json({ ok: true, message: "Event registration closed", event });
  } catch (err) {
    next(err);
  }
});

// POST /api/events/:id/complete - mark event completed (club admin required)
router.post("/:id/complete", requireClub, async (req, res, next) => {
  try {
    const { id } = req.params;
    const event = await Event.findOne({ _id: id, club: req.auth.clubId });
    if (!event) throw new NotFoundError("Event not found");

    event.status = "completed";
    await event.save();
    return res.json({ ok: true, message: "Event marked as completed", event });
  } catch (err) {
    next(err);
  }
});

// POST /api/events/:id/reopen - reopen event registration (club admin required)
router.post("/:id/reopen", requireClub, async (req, res, next) => {
  try {
    const { id } = req.params;

    const outcome = await withTransaction(async (session) => {
      const event = await Event.findOne({ _id: id, club: req.auth.clubId }).session(
        session,
      );
      if (!event) throw new NotFoundError("Event not found");

      const wasOpen = event.status === "open";
      event.status = "open";
      await event.save({ session });

      let promotedRegistrations = [];
      const hasOpenSeats =
        event.capacity === null ||
        event.capacity === undefined ||
        event.approvedCount < event.capacity;

      if (
        !wasOpen &&
        !getWaitlistPromotionRejectionReason(event) &&
        hasOpenSeats &&
        (event.waitlistedCount ?? 0) > 0
      ) {
        const maxPromotions =
          event.capacity === null || event.capacity === undefined
            ? 100
            : Math.max(0, event.capacity - event.approvedCount);
        promotedRegistrations =
          await registrationReviewService.promoteWaitlistSlots(event._id, {
            maxPromotions,
            session,
            performedBy:
              req.auth.clubSlug || String(req.auth.clubId) || "club_admin",
          });
      }

      return { event, promotedRegistrations };
    });

    if (outcome.promotedRegistrations.length > 0) {
      await registrationReviewService.notifyPromotedRegistrations(
        outcome.promotedRegistrations,
      );
    }

    return res.json({
      ok: true,
      message: "Event reopened",
      event: outcome.event,
      promotedCount: outcome.promotedRegistrations.length,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/events/:id - delete event (club admin required)
router.delete("/:id", requireClub, async (req, res, next) => {
  try {
    const { id } = req.params;
    const event = await Event.findOne({ _id: id, club: req.auth.clubId });
    if (!event) {
      throw new NotFoundError("Event not found");
    }

    await Event.deleteOne({ _id: id, club: req.auth.clubId });
    return res.json({ ok: true, message: "Event deleted successfully" });
  } catch (err) {
    next(err);
  }
});

export default router;
