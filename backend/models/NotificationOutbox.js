import mongoose from "mongoose";

export const NOTIFICATION_OUTBOX_STATUSES = [
  "pending",
  "processing",
  "sent",
  "failed",
  "dead_letter",
];

const notificationAuditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    performedBy: { type: String, default: "system" },
    note: { type: String, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: true },
);

const notificationOutboxSchema = new mongoose.Schema(
  {
    clubId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Club",
      default: null,
      index: true,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
      default: "registration",
    },
    entityId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    recipient: {
      type: [String],
      required: true,
      default: [],
    },
    dedupKey: {
      type: String,
      required: true,
      trim: true,
    },
    /**
     * Pre-rendered email payload ({ subject, html, text, from, replyTo }).
     * Marked select: false so admin monitoring queries never load email bodies or PII.
     */
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: NOTIFICATION_OUTBOX_STATUSES,
      required: true,
      default: "pending",
    },
    attempts: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      required: true,
      default: 5,
      min: 1,
    },
    nextAttemptAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lockedBy: {
      type: String,
      default: null,
    },
    leaseExpiresAt: {
      type: Date,
      default: null,
    },
    lastErrorSafe: {
      type: String,
      default: null,
    },
    providerName: {
      type: String,
      default: null,
    },
    providerMessageId: {
      type: String,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    auditHistory: {
      type: [notificationAuditEntrySchema],
      default: [],
    },
  },
  { timestamps: true },
);

// Unique deduplication key guarantees idempotent outbox enqueue across concurrent callers
notificationOutboxSchema.index({ dedupKey: 1 }, { unique: true });

// Atomic worker claim index for due pending/failed items
notificationOutboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });

// Lease recovery index for crashed/stalled workers
notificationOutboxSchema.index({ status: 1, leaseExpiresAt: 1 });

// Tenant-isolated admin monitoring index
notificationOutboxSchema.index({ clubId: 1, status: 1, createdAt: -1 });

export default mongoose.models.NotificationOutbox ||
  mongoose.model("NotificationOutbox", notificationOutboxSchema);
