import mongoose from "mongoose";
import { buildDateFilter } from "../validators/registration.validators.js";

/**
 * Canonical action names written to Registration.history across the backend:
 * - registration.service.js: submitted, waitlisted, resubmitted
 * - registration-review.service.js: waitlist_promoted, requested_correction, approved, rejected, cancelled, duplicate_flag_resolved
 * - check-in.service.js: check_in, check_in_override
 * - payment.service.js: payment_order_created, payment_authorized, payment_captured, payment_failed,
 *   payment_refunded, payment_partially_refunded, payment_disputed, payment_reconciliation_required
 */
export const AUDIT_WORKFLOW_ACTIONS = Object.freeze([
  "submitted",
  "waitlisted",
  "waitlist_promoted",
  "requested_correction",
  "resubmitted",
  "approved",
  "rejected",
  "cancelled",
  "duplicate_flag_resolved",
  "check_in",
  "check_in_override",
]);

export const AUDIT_PAYMENT_ACTIONS = Object.freeze([
  "payment_order_created",
  "payment_authorized",
  "payment_captured",
  "payment_failed",
  "payment_refunded",
  "payment_partially_refunded",
  "payment_disputed",
  "payment_reconciliation_required",
]);

export const ALL_AUDIT_ACTIONS = Object.freeze([
  ...AUDIT_WORKFLOW_ACTIONS,
  ...AUDIT_PAYMENT_ACTIONS,
]);

export const AUDIT_ACTION_ALIASES = Object.freeze({
  checked_in: "check_in",
});

export const VALID_REGISTRATION_STATUSES = Object.freeze([
  "pending",
  "waitlisted",
  "approved",
  "rejected",
  "cancelled",
  "needs_correction",
  "resubmitted",
  "under_review",
]);

const SENSITIVE_KEY_PATTERN =
  /^(accessToken|accessTokenHash|token|secret|password|passwordHash|webhookSecret|keySecret|apiSecret|key_secret)$/i;

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function normalizeAuditAction(rawAction) {
  if (typeof rawAction !== "string") return "";
  const trimmed = rawAction.trim().toLowerCase();
  if (!trimmed) return "";
  return AUDIT_ACTION_ALIASES[trimmed] || trimmed;
}

export function getActionQueryValues(rawAction) {
  const normalized = normalizeAuditAction(rawAction);
  if (!normalized) return null;
  const aliases = Object.entries(AUDIT_ACTION_ALIASES)
    .filter(([, target]) => target === normalized)
    .map(([alias]) => alias);
  return aliases.length > 0 ? [normalized, ...aliases] : [normalized];
}

export function sanitizeAuditChanges(changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    return null;
  }

  const sanitized = {};
  for (const [key, val] of Object.entries(changes)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const nested = {};
      for (const [nk, nv] of Object.entries(val)) {
        if (!SENSITIVE_KEY_PATTERN.test(nk)) {
          nested[nk] = nv;
        }
      }
      sanitized[key] = nested;
    } else {
      sanitized[key] = val;
    }
  }
  return Object.keys(sanitized).length > 0 ? sanitized : null;
}

export function buildAuditEventId(registrationId, entry, index = 0) {
  const regIdStr = String(registrationId);
  if (entry && entry._id) {
    return `${regIdStr}:${String(entry._id)}`;
  }
  const safeIndex = Number.isInteger(index) && index >= 0 ? index : 0;
  return `${regIdStr}:idx-${safeIndex}`;
}

export function sanitizeHistoryList(history) {
  if (!Array.isArray(history)) return [];
  return history.map((item) => ({
    action: normalizeAuditAction(item?.action || "") || "submitted",
    status: item?.status || "pending",
    performedBy: item?.performedBy || null,
    note: item?.note || null,
    changes: sanitizeAuditChanges(item?.changes),
    timestamp: item?.timestamp ? new Date(item.timestamp).toISOString() : null,
  }));
}

/**
 * Serializes a flattened MongoDB aggregation audit row into a safe, strict API payload.
 * Never includes accessTokenHash, raw access tokens, payment secrets, or webhook secrets.
 */
export function serializeAuditEvent(row) {
  const registrationId = String(row._id);
  const entry = row.historyEntry || {};
  const historyIndex = typeof row.historyIndex === "number" ? row.historyIndex : 0;
  const auditEventId = buildAuditEventId(registrationId, entry, historyIndex);

  const rawAction = typeof entry.action === "string" ? entry.action.trim() : "";
  const action = normalizeAuditAction(rawAction) || normalizeAuditAction(row.status) || "submitted";

  const eventSummary = row.eventSummary && row.eventSummary._id
    ? {
        _id: String(row.eventSummary._id),
        name: row.eventSummary.name || "",
        slug: row.eventSummary.slug || "",
        venue: row.eventSummary.venue || "",
        fee: row.eventSummary.fee ?? 0,
        date: row.eventSummary.date || null,
      }
    : null;

  const timestamp = entry.timestamp || row.updatedAt || row.createdAt || null;

  return {
    auditEventId,
    _id: auditEventId,
    registrationId,
    regNo: row.regNo || null,
    studentName: row.studentName || "",
    studentEmail: row.studentEmail || "",
    studentPhone: row.studentPhone || "",
    college: row.college || "",
    amount: row.amount ?? 0,
    utr: row.utr || "",
    referralCode: row.referralCode || null,
    paymentScreenshot: row.paymentScreenshot || "",
    paymentState: row.paymentState || "pending",
    event: eventSummary,
    action,
    rawAction: rawAction || action,
    registrationStatus: row.status || "pending",
    status: row.status || "pending",
    entryStatus: entry.status || row.status || "pending",
    actor: entry.performedBy || null,
    performedBy: entry.performedBy || null,
    reviewedBy: row.reviewedBy || null,
    note: entry.note || null,
    changes: sanitizeAuditChanges(entry.changes),
    timestamp: timestamp ? new Date(timestamp).toISOString() : null,
    rejectionReason: row.rejectionReason || null,
    correctionNote: row.correctionNote || null,
    attendanceStatus: row.attendanceStatus || "not_marked",
    checkedInAt: row.checkedInAt ? new Date(row.checkedInAt).toISOString() : null,
    checkedInBy: row.checkedInBy || null,
    checkInSource: row.checkInSource || null,
    history: sanitizeHistoryList(row.history),
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

export const AUDIT_EVENT_LOOKUP_AND_PROJECT_STAGES = Object.freeze([
  {
    $lookup: {
      from: "events",
      let: { eventId: "$event" },
      pipeline: [
        { $match: { $expr: { $eq: ["$_id", "$$eventId"] } } },
        { $project: { _id: 1, name: 1, slug: 1, venue: 1, fee: 1, date: 1 } },
      ],
      as: "_eventLookup",
    },
  },
  {
    $project: {
      _id: 1,
      regNo: 1,
      studentName: 1,
      studentEmail: 1,
      studentPhone: 1,
      college: 1,
      amount: 1,
      utr: 1,
      referralCode: 1,
      paymentScreenshot: 1,
      paymentState: 1,
      status: 1,
      reviewedBy: 1,
      rejectionReason: 1,
      correctionNote: 1,
      attendanceStatus: 1,
      checkedInAt: 1,
      checkedInBy: 1,
      checkInSource: 1,
      history: 1,
      historyEntry: 1,
      historyIndex: 1,
      createdAt: 1,
      updatedAt: 1,
      eventSummary: { $arrayElemAt: ["$_eventLookup", 0] },
    },
  },
]);

/**
 * Builds the base MongoDB aggregation pipeline (match, unwind, post-match, sort)
 * before $facet pagination or $lookup projection.
 */
export function buildAuditBasePipeline({
  clubId,
  query = {},
  eventId = null,
}) {
  const clubObjId = new mongoose.Types.ObjectId(String(clubId));
  const preMatch = { club: clubObjId };

  // Registration status filter
  const statusParam = typeof query.status === "string" ? query.status.trim().toLowerCase() : "";
  if (statusParam && statusParam !== "all" && VALID_REGISTRATION_STATUSES.includes(statusParam)) {
    preMatch.status = statusParam;
  }

  // Event filter (already scoped to clubId)
  if (eventId) {
    preMatch.event = new mongoose.Types.ObjectId(String(eventId));
  }

  // Safe regNo / participant search
  const rawSearch =
    typeof query.search === "string"
      ? query.search.trim()
      : typeof query.q === "string"
        ? query.q.trim()
        : typeof query.regNo === "string"
          ? query.regNo.trim()
          : "";
  if (rawSearch) {
    const safePattern = escapeRegex(rawSearch);
    const regex = new RegExp(safePattern, "i");
    preMatch.$or = [
      { regNo: { $regex: new RegExp(`^${safePattern}`, "i") } },
      { studentName: regex },
      { studentEmail: regex },
      { utr: regex },
    ];
  }

  // Post-unwind match on flattened history entries
  const postMatch = {};

  const actionParam = typeof query.action === "string" ? query.action.trim() : "";
  if (actionParam && actionParam.toLowerCase() !== "all") {
    const actionValues = getActionQueryValues(actionParam);
    if (actionValues) {
      postMatch["historyEntry.action"] =
        actionValues.length === 1 ? actionValues[0] : { $in: actionValues };
    }
  }

  const actorParam =
    typeof query.actor === "string"
      ? query.actor.trim()
      : typeof query.reviewer === "string"
        ? query.reviewer.trim()
        : "";
  if (actorParam) {
    postMatch["historyEntry.performedBy"] = {
      $regex: escapeRegex(actorParam),
      $options: "i",
    };
  }

  const dateFilter = buildDateFilter(query.from, query.to);
  if (dateFilter) {
    postMatch["historyEntry.timestamp"] = dateFilter;
  }

  const pipeline = [
    { $match: preMatch },
    // Synthesize a fallback history entry only for legacy records with empty/missing history
    {
      $addFields: {
        _effectiveHistory: {
          $cond: {
            if: { $gt: [{ $size: { $ifNull: ["$history", []] } }, 0] },
            then: "$history",
            else: [
              {
                _id: { $concat: [{ $toString: "$_id" }, ":fallback:", "$status"] },
                action: {
                  $switch: {
                    branches: [
                      { case: { $eq: ["$status", "waitlisted"] }, then: "waitlisted" },
                      { case: { $eq: ["$status", "pending"] }, then: "submitted" },
                      { case: { $eq: ["$status", "needs_correction"] }, then: "requested_correction" },
                      { case: { $eq: ["$status", "resubmitted"] }, then: "resubmitted" },
                      { case: { $eq: ["$status", "approved"] }, then: "approved" },
                      { case: { $eq: ["$status", "rejected"] }, then: "rejected" },
                      { case: { $eq: ["$status", "cancelled"] }, then: "cancelled" },
                    ],
                    default: "submitted",
                  },
                },
                status: "$status",
                performedBy: { $ifNull: ["$reviewedBy", "contributor"] },
                note: { $ifNull: ["$rejectionReason", "$correctionNote"] },
                changes: null,
                timestamp: { $ifNull: ["$updatedAt", "$createdAt"] },
              },
            ],
          },
        },
      },
    },
    {
      $unwind: {
        path: "$_effectiveHistory",
        includeArrayIndex: "historyIndex",
        preserveNullAndEmptyArrays: false,
      },
    },
    {
      $addFields: {
        historyEntry: "$_effectiveHistory",
      },
    },
  ];

  if (Object.keys(postMatch).length > 0) {
    pipeline.push({ $match: postMatch });
  }

  pipeline.push({
    $sort: {
      "historyEntry.timestamp": -1,
      _id: -1,
      historyIndex: -1,
    },
  });

  return pipeline;
}

/**
 * Builds the full MongoDB aggregation pipeline (base + lookup + allowlist projection).
 */
export function buildAuditAggregationPipeline(params) {
  return [
    ...buildAuditBasePipeline(params),
    ...AUDIT_EVENT_LOOKUP_AND_PROJECT_STAGES,
  ];
}
