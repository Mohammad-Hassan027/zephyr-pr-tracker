import mongoose from "mongoose";
import registrationRepository from "../../repositories/registration.repository.js";
import { parsePagination, buildDateFilter } from "../../validators/registration.validators.js";
import { AppError, ForbiddenError } from "../../utils/errors.js";
import {
  buildAuditBasePipeline,
  serializeAuditEvent,
} from "../../utils/audit-events.js";

export const registrationStatsService = {
  async getPendingQueue({ auth, query }) {
    const validStatuses = [
      "pending",
      "needs_correction",
      "waitlisted",
    ];
    const filter = {};
    if (query.status && validStatuses.includes(query.status)) {
      filter.status = query.status;
    } else {
      filter.status = { $in: validStatuses };
    }

    if (auth.clubId) {
      filter.club = auth.clubId;
    }

    if (auth.role === "pr") {
      filter.referralCode = auth.code;
    } else if (query.code) {
      filter.referralCode = String(query.code).toUpperCase();
    }

    if (query.event) {
      const evFilter = { slug: String(query.event).trim() };
      if (auth.clubId) evFilter.club = auth.clubId;
      const ev = await registrationRepository.findEventBySlugAndClub(
        evFilter.slug,
        auth.clubId
      );
      if (!ev) {
        return {
          items: [],
          pagination: {
            total: 0,
            page: 1,
            limit: 20,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        };
      }
      filter.event = ev._id;
    }

    if (query.college) {
      filter.college = { $regex: String(query.college).trim(), $options: "i" };
    }

    const dateFilter = buildDateFilter(query.from, query.to);
    if (dateFilter) {
      filter.createdAt = dateFilter;
    }

    const { page, limit, skip } = parsePagination(query);

    const { total, items } = await registrationRepository.findPaginatedQueue(filter, {
      skip,
      limit,
      populate: "event",
    });

    const totalPages = Math.ceil(total / limit);

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  },

  async getStatsSummary(auth) {
    const clubId = auth.clubId;
    const clubObjId = new mongoose.Types.ObjectId(String(clubId));

    const events = await registrationRepository.findEventsByClub(clubId);
    const [approvedCounts, attendanceCounts, waitlistedCounts, heldCounts] = await Promise.all([
      registrationRepository.aggregate([
        { $match: { status: "approved", club: clubObjId } },
        { $group: { _id: "$event", count: { $sum: 1 } } },
      ]),
      registrationRepository.aggregate([
        { $match: { status: "approved", attendanceStatus: "present", club: clubObjId } },
        { $group: { _id: "$event", checkedInCount: { $sum: 1 } } },
      ]),
      registrationRepository.aggregate([
        { $match: { status: "waitlisted", club: clubObjId } },
        { $group: { _id: "$event", waitlistedCount: { $sum: 1 } } },
      ]),
      registrationRepository.aggregate([
        { $match: { seatReservedAt: { $ne: null }, club: clubObjId } },
        { $group: { _id: "$event", heldCount: { $sum: 1 } } },
      ]),
    ]);

    const countsMap = Object.fromEntries(
      approvedCounts.map((item) => [String(item._id), item.count])
    );
    const attendanceMap = Object.fromEntries(
      attendanceCounts.map((item) => [String(item._id), item.checkedInCount])
    );
    const waitlistMap = Object.fromEntries(
      waitlistedCounts.map((item) => [String(item._id), item.waitlistedCount])
    );
    const heldMap = Object.fromEntries(
      heldCounts.map((item) => [String(item._id), item.heldCount])
    );

    const stats = events.map((ev) => {
      const count = countsMap[String(ev._id)] || 0;
      const checkedInCount = attendanceMap[String(ev._id)] || 0;
      const waitlistedCount = waitlistMap[String(ev._id)] ?? ev.waitlistedCount ?? 0;
      const heldCount = heldMap[String(ev._id)] || 0;
      const occupiedCount = count + heldCount;
      const attendanceRate = count > 0 ? Math.round((checkedInCount / count) * 100) : 0;
      const capacity = ev.capacity ?? null;
      const remainingCapacity = capacity === null ? null : Math.max(0, capacity - occupiedCount);

      return {
        eventId: ev._id,
        name: ev.name,
        slug: ev.slug,
        capacity,
        approvedCount: count,
        heldCount,
        occupiedCount,
        remainingCapacity,
        waitlistedCount,
        waitlistEnabled: ev.waitlistEnabled !== false,
        isFull: capacity !== null && occupiedCount >= capacity,
        count,
        checkedInCount,
        attendanceRate,
      };
    });

    stats.sort((a, b) => b.count - a.count);
    return stats;
  },

  async getLeaderboard(auth) {
    const clubId = auth.clubId;
    const clubObjId = new mongoose.Types.ObjectId(String(clubId));

    const leaderboard = await registrationRepository.aggregate([
      { $match: { status: "approved", referralCode: { $ne: null }, club: clubObjId } },
      { $group: { _id: "$referralCode", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const members = await registrationRepository.findPRMembersByClub(clubId);
    const counts = Object.fromEntries(leaderboard.map((l) => [l._id, l.count]));
    const full = members
      .map((m) => ({ name: m.name, code: m.code, count: counts[m.code] || 0 }))
      .sort((a, b) => b.count - a.count);

    return full;
  },

  async getMemberStats({ auth, query }) {
    const code =
      auth.role === "pr"
        ? auth.code
        : query.code
        ? String(query.code).toUpperCase()
        : null;

    if (!code) {
      throw new AppError("Referral code required", 400);
    }

    const filter = { referralCode: code };
    const aggregateFilter = { referralCode: code };
    if (auth.clubId) {
      filter.club = auth.clubId;
      aggregateFilter.club = new mongoose.Types.ObjectId(String(auth.clubId));
    }

    const [club, totalApproved, totalPending, totalRejected, revenueAgg, referrals] =
      await Promise.all([
        auth.clubId ? registrationRepository.findClubById(auth.clubId) : Promise.resolve(null),
        registrationRepository.countDocuments({ ...filter, status: "approved" }),
        registrationRepository.countDocuments({ ...filter, status: "pending" }),
        registrationRepository.countDocuments({ ...filter, status: "rejected" }),
        registrationRepository.aggregate([
          { $match: { ...aggregateFilter, status: "approved" } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
        registrationRepository.findWithFilter(filter, {
          populate: "event",
          sort: { createdAt: -1 },
          limit: 100,
        }),
      ]);

    const totalRevenue = revenueAgg[0]?.total || 0;

    return {
      code,
      clubSlug: club?.slug || null,
      clubName: club?.name || null,
      totalApproved,
      totalPending,
      totalRejected,
      totalRevenue,
      referrals: referrals.map((r) => ({
        id: r._id,
        regNo: r.regNo || null,
        studentName: r.studentName,
        studentEmail: r.studentEmail,
        studentPhone: r.studentPhone,
        college: r.college,
        amount: r.amount,
        status: r.status,
        rejectionReason: r.rejectionReason,
        event: r.event,
        createdAt: r.createdAt,
      })),
    };
  },

  async getAuditLog({ auth, query = {} }) {
    if (!auth || (auth.role !== "club" && auth.role !== "admin")) {
      throw new ForbiddenError("Club admin access required");
    }
    if (!auth.clubId) {
      throw new ForbiddenError("Club identity required");
    }

    const clubId = auth.clubId;
    const { page, limit, skip } = parsePagination(query);

    let scopedEventId = null;
    const eventParam =
      typeof query.event === "string"
        ? query.event.trim()
        : typeof query.eventId === "string"
          ? query.eventId.trim()
          : "";
    if (eventParam && eventParam.toLowerCase() !== "all") {
      const ev = mongoose.Types.ObjectId.isValid(eventParam)
        ? await registrationRepository.findEventByIdAndClub(eventParam, clubId)
        : await registrationRepository.findEventBySlugAndClub(eventParam, clubId);
      if (!ev) {
        return {
          items: [],
          pagination: {
            total: 0,
            page,
            limit,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        };
      }
      scopedEventId = ev._id;
    }

    const basePipeline = buildAuditBasePipeline({
      clubId,
      query,
      eventId: scopedEventId,
    });

    const { total, items: rawItems } = await registrationRepository.findPaginatedAuditEvents(
      basePipeline,
      { skip, limit },
    );

    const items = rawItems.map(serializeAuditEvent);
    const totalPages = Math.ceil(total / limit);

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  },
};

export default registrationStatsService;
