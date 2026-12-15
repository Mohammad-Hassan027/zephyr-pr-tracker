import mongoose from "mongoose";
import Registration from "../models/Registration.js";
import Event from "../models/Event.js";
import Club from "../models/Club.js";
import PRMember from "../models/PRMember.js";
import { nextSequence } from "../models/Counter.js";
import { AUDIT_EVENT_LOOKUP_AND_PROJECT_STAGES } from "../utils/audit-events.js";
import { ACCESS_TOKEN_SELECT } from "../utils/registration-access.js";

export const registrationRepository = {
  async findClubBySlug(slug) {
    if (!slug) return null;
    return Club.findOne({ slug: String(slug).trim().toLowerCase() });
  },

  async findClubById(clubId) {
    if (!clubId) return null;
    return Club.findById(clubId);
  },

  async findEventBySlugAndClub(eventSlug, clubId) {
    if (!eventSlug || !clubId) return null;
    return Event.findOne({ slug: String(eventSlug).trim(), club: clubId });
  },

  async findEventByIdAndClub(eventId, clubId) {
    if (!eventId || !clubId || !mongoose.Types.ObjectId.isValid(String(eventId))) {
      return null;
    }
    return Event.findOne({ _id: eventId, club: clubId });
  },

  async findEventById(eventId, session = null) {
    if (!eventId) return null;
    const query = Event.findById(eventId);
    if (session) query.session(session);
    return query;
  },

  async findEventsByClub(clubId) {
    return Event.find({ club: clubId }).sort({ date: 1 });
  },

  async findPRMemberByCodeAndClub(code, clubId) {
    if (!code || !clubId) return null;
    return PRMember.findOne({
      code: String(code).toUpperCase(),
      club: clubId,
    });
  },

  async findPRMembersByClub(clubId) {
    return PRMember.find({ club: clubId });
  },

  /**
   * Atomically reserve one capacity slot for an event.
   *
   * Uses a single findOneAndUpdate with a conditional filter so that the check
   * and increment are a single atomic operation — eliminating the read-then-write
   * TOCTOU race that would exist with a separate count query + update.
   *
   * Filter passes only when:
   *   - capacity is null (unlimited), OR
   *   - approvedCount is strictly less than capacity
   *
   * @param {string|ObjectId} eventId
   * @param {mongoose.ClientSession|null} session
   * @returns {Promise<Event|null>} Updated event document, or null if event is full / not found
   */
  async reserveEventCapacity(eventId, session = null) {
    if (!eventId) return null;
    const queryOptions = { returnDocument: "after" };
    if (session) queryOptions.session = session;

    return Event.findOneAndUpdate(
      {
        _id: eventId,
        // Passes when unlimited OR still has space
        $or: [{ capacity: null }, { $expr: { $lt: ["$approvedCount", "$capacity"] } }],
      },
      { $inc: { approvedCount: 1 } },
      queryOptions
    );
  },

  /**
   * Atomically release one capacity slot for an event.
   *
   * Idempotent: the filter requires approvedCount > 0 so the counter cannot go
   * negative. If the event has no capacity set (unlimited) or approvedCount is
   * already 0, the update simply matches zero documents — no error is thrown.
   *
   * @param {string|ObjectId} eventId
   * @param {mongoose.ClientSession|null} session
   * @returns {Promise<Event|null>} Updated event document, or null if already at 0
   */
  async releaseEventCapacity(eventId, session = null) {
    if (!eventId) return null;
    const queryOptions = { returnDocument: "after" };
    if (session) queryOptions.session = session;

    return Event.findOneAndUpdate(
      {
        _id: eventId,
        approvedCount: { $gt: 0 }, // Idempotency guard: never go negative
      },
      { $inc: { approvedCount: -1 } },
      queryOptions
    );
  },

  /**
   * Returns current capacity info for an event.
   * Used by the UI to show remaining seats and the admin consistency check.
   *
   * @param {string|ObjectId} eventId
   * @returns {Promise<{capacity: number|null, approvedCount: number, waitlistedCount: number, waitlistEnabled: boolean, remaining: number|null, isFull: boolean}|null>}
   */
  async getEventCapacityInfo(eventId, session = null) {
    if (!eventId) return null;
    const query = Event.findById(eventId).select("capacity approvedCount waitlistedCount waitlistEnabled");
    if (session) query.session(session);
    const event = await query.lean();
    if (!event) return null;
    const remaining =
      event.capacity === null ? null : Math.max(0, event.capacity - event.approvedCount);
    return {
      capacity: event.capacity,
      approvedCount: event.approvedCount,
      waitlistedCount: event.waitlistedCount ?? 0,
      waitlistEnabled: event.waitlistEnabled !== false,
      remaining,
      isFull: event.capacity !== null && event.approvedCount >= event.capacity,
    };
  },

  async incrementEventWaitlist(eventId, session = null) {
    if (!eventId) return null;
    const queryOptions = { returnDocument: "after" };
    if (session) queryOptions.session = session;
    return Event.findByIdAndUpdate(
      eventId,
      { $inc: { waitlistedCount: 1 } },
      queryOptions
    );
  },

  async decrementEventWaitlist(eventId, session = null) {
    if (!eventId) return null;
    const queryOptions = { returnDocument: "after" };
    if (session) queryOptions.session = session;
    return Event.findOneAndUpdate(
      { _id: eventId, waitlistedCount: { $gt: 0 } },
      { $inc: { waitlistedCount: -1 } },
      queryOptions
    );
  },

  async findNextWaitlistedRegistration(eventId, session = null) {
    if (!eventId) return null;
    const query = Registration.findOne({
      event: eventId,
      status: "waitlisted",
    }).sort({ waitlistedAt: 1, createdAt: 1 });
    if (session) query.session(session);
    return query;
  },

  async getWaitlistPosition(eventId, registration, session = null) {
    if (!eventId || !registration || registration.status !== "waitlisted") {
      return null;
    }
    const refTime = registration.waitlistedAt || registration.createdAt || new Date();
    const query = Registration.countDocuments({
      event: eventId,
      status: "waitlisted",
      $or: [
        { waitlistedAt: { $lt: refTime } },
        { waitlistedAt: refTime, _id: { $lte: registration._id } },
        { waitlistedAt: null, createdAt: { $lte: refTime } },
      ],
    });
    if (session) query.session(session);
    const count = await query;
    return Math.max(1, count);
  },

  async countApprovedRegistrationsForEvent(eventId, session = null) {
    const query = Registration.countDocuments({ event: eventId, status: "approved" });
    if (session) query.session(session);
    return query;
  },

  async findRegistrationByEventAndEmail(eventId, studentEmail) {
    if (!eventId || !studentEmail) return null;
    return Registration.findOne({
      event: eventId,
      studentEmail: String(studentEmail).trim().toLowerCase(),
    });
  },

  async createRegistration(data, session = null) {
    if (session) {
      const [registration] = await Registration.create([data], { session });
      return registration;
    }
    return Registration.create(data);
  },

  async findRegistrationById(
    id,
    { populate = true, session = null, selectAccessToken = false } = {},
  ) {
    let query = Registration.findById(id);
    if (selectAccessToken) query = query.select(ACCESS_TOKEN_SELECT);
    if (populate) {
      query = query
        .populate("event", "name slug date venue fee description capacity approvedCount waitlistedCount waitlistEnabled")
        .populate("club", "name slug email");
    }
    if (session) {
      query = query.session(session);
    }
    return query;
  },

  async findRegistrationsByFilter(filter, { populate = true } = {}) {
    let query = Registration.find(filter);
    if (populate) {
      query = query
        .populate("event", "name slug date venue fee description capacity approvedCount waitlistedCount waitlistEnabled")
        .populate("club", "name slug email");
    }
    return query.sort({ createdAt: -1 }).lean();
  },

  async findPaginatedQueue(filter, { skip, limit, populate = "event" } = {}) {
    const [total, items] = await Promise.all([
      Registration.countDocuments(filter),
      Registration.find(filter)
        .populate(populate, "name slug venue fee date capacity approvedCount waitlistedCount waitlistEnabled")
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return { total, items };
  },

  async findPaginatedAudit(filter, { skip, limit } = {}) {
    const [total, items] = await Promise.all([
      Registration.countDocuments(filter),
      Registration.find(filter)
        .populate("event", "name slug venue fee date")
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return { total, items };
  },

  async findPaginatedAuditEvents(basePipeline, { skip = 0, limit = 20 } = {}) {
    const [facetResult] = await Registration.aggregate([
      ...basePipeline,
      {
        $facet: {
          metadata: [{ $count: "total" }],
          items: [
            { $skip: skip },
            { $limit: limit },
            ...AUDIT_EVENT_LOOKUP_AND_PROJECT_STAGES,
          ],
        },
      },
    ]);

    const total = facetResult?.metadata?.[0]?.total ?? 0;
    const items = Array.isArray(facetResult?.items) ? facetResult.items : [];
    return { total, items };
  },

  aggregateCursor(pipeline) {
    return Registration.aggregate(pipeline).cursor();
  },

  async aggregate(pipeline) {
    return Registration.aggregate(pipeline);
  },

  async countDocuments(filter) {
    return Registration.countDocuments(filter);
  },

  async findWithFilter(filter, { populate = null, sort = null, limit = null } = {}) {
    let query = Registration.find(filter);
    if (populate) {
      query = query.populate(populate, "name slug venue fee date");
    }
    if (sort) {
      query = query.sort(sort);
    }
    if (limit) {
      query = query.limit(limit);
    }
    return query.lean();
  },

  async findRegistrationByRegNo(regNo, { populate = true, session = null } = {}) {
    if (!regNo) return null;
    let query = Registration.findOne({ regNo: String(regNo).trim().toUpperCase() });
    if (populate) {
      query = query
        .populate("event", "name slug date venue fee description capacity approvedCount")
        .populate("club", "name slug email");
    }
    if (session) query = query.session(session);
    return query;
  },

  async searchApprovedRegistrations({ clubId, eventId, search, limit = 20 }) {
    const filter = {
      status: "approved",
      club: clubId,
    };
    if (eventId) {
      filter.event = eventId;
    }

    if (search && String(search).trim()) {
      const term = String(search).trim();
      const regex = new RegExp(term, "i");
      filter.$or = [
        { regNo: { $regex: new RegExp(`^${term}`, "i") } },
        { studentName: regex },
        { studentEmail: regex },
        { studentPhone: regex },
        { utr: regex },
      ];
    }

    return Registration.find(filter)
      .populate("event", "name slug date venue fee")
      .populate("club", "name slug")
      .sort({ checkedInAt: -1, createdAt: -1 })
      .limit(limit)
      .lean();
  },

  async countAttendanceForEvent(eventId) {
    if (!eventId) return { approved: 0, present: 0, absent: 0, notMarked: 0 };
    const [stats] = await Registration.aggregate([
      { $match: { event: new mongoose.Types.ObjectId(String(eventId)), status: "approved" } },
      {
        $group: {
          _id: null,
          approved: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $eq: ["$attendanceStatus", "present"] }, 1, 0] },
          },
          absent: {
            $sum: { $cond: [{ $eq: ["$attendanceStatus", "absent"] }, 1, 0] },
          },
          notMarked: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $eq: ["$attendanceStatus", "not_marked"] },
                    { $not: ["$attendanceStatus"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);
    return stats || { approved: 0, present: 0, absent: 0, notMarked: 0 };
  },

  async getNextRegistrationSequence(session = null) {
    const seq = await nextSequence("regNo", session);
    return `REG-${String(seq).padStart(4, "0")}`;
  },

  async findMatchesForDuplicateDetection({
    eventId,
    clubId,
    normalizedEmail,
    normalizedPhone,
    normalizedUtr,
    paymentScreenshotPublicId,
    excludeRegistrationId = null,
    session = null,
  }) {
    const conditions = [];

    if (eventId && normalizedEmail) {
      conditions.push({ event: eventId, normalizedEmail });
      conditions.push({ event: eventId, studentEmail: normalizedEmail });
    }

    if (eventId && normalizedPhone && normalizedPhone.length >= 7) {
      conditions.push({ event: eventId, normalizedPhone });
    }

    if (normalizedUtr && normalizedUtr.length >= 4) {
      conditions.push({ normalizedUtr });
      conditions.push({ utr: normalizedUtr });
    }

    if (paymentScreenshotPublicId) {
      conditions.push({ paymentScreenshotPublicId });
    }

    // Include recent registrations for the same event (limit to last 50) for name similarity / frequency
    if (eventId) {
      conditions.push({ event: eventId });
    }

    if (conditions.length === 0) return [];

    const filter = { $or: conditions };
    if (excludeRegistrationId) {
      filter._id = { $ne: excludeRegistrationId };
    }

    const query = Registration.find(filter)
      .select(
        "_id regNo studentName studentEmail studentPhone college utr normalizedEmail normalizedPhone normalizedUtr paymentScreenshot paymentScreenshotPublicId status event club createdAt suspicionFlags"
      )
      .sort({ createdAt: -1 })
      .limit(100);

    if (session) query.session(session);
    return query.lean();
  },

  async findApprovedRegistrationByUtr(normalizedUtr, excludeRegistrationId = null, session = null) {
    if (!normalizedUtr || typeof normalizedUtr !== "string" || normalizedUtr.trim().length === 0) {
      return null;
    }

    const cleanUtr = normalizedUtr.trim().toUpperCase();
    const filter = {
      $or: [{ normalizedUtr: cleanUtr }, { utr: cleanUtr }],
      status: "approved",
    };

    if (excludeRegistrationId) {
      filter._id = { $ne: excludeRegistrationId };
    }

    const query = Registration.findOne(filter);
    if (session) query.session(session);
    return query;
  },

  async updateDuplicateResolution(id, resolutionData, session = null) {
    const query = Registration.findByIdAndUpdate(
      id,
      {
        $set: {
          "suspicionFlags.resolution": resolutionData,
          "suspicionFlags.isSuspicious": resolutionData.status === "pending" || resolutionData.status === "confirmed_duplicate",
        },
      },
      { returnDocument: "after" }
    );
    if (session) query.session(session);
    return query;
  },
};

export default registrationRepository;
