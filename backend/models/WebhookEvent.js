import mongoose from "mongoose";

export const WEBHOOK_EVENT_STATUSES = [
  "received",
  "processing",
  "processed",
  "ignored",
  "failed",
  "dead_letter",
];

const webhookEventSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: ["razorpay", "stripe"],
      required: true,
      default: "razorpay",
    },
    providerEventId: {
      type: String,
      required: true,
      trim: true,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
    },
    signatureVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    receivedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    payloadHash: {
      type: String,
      required: true,
      trim: true,
    },
    payloadRedacted: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    rawPayloadEncrypted: {
      type: Buffer,
      default: null,
      select: false,
    },
    status: {
      type: String,
      enum: WEBHOOK_EVENT_STATUSES,
      required: true,
      default: "received",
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
      default: Date.now,
    },
    processedAt: {
      type: Date,
      default: null,
    },
    lastErrorSafe: {
      type: String,
      default: null,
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
    correlationId: {
      type: String,
      default: null,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
    },
    registrationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Registration",
      default: null,
    },
    clubId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Club",
      default: null,
    },
  },
  { timestamps: true },
);

webhookEventSchema.index({ provider: 1, providerEventId: 1 }, { unique: true });
webhookEventSchema.index({ status: 1, nextAttemptAt: 1, receivedAt: 1 });
webhookEventSchema.index({ status: 1, leaseExpiresAt: 1 });
webhookEventSchema.index({ clubId: 1, status: 1, receivedAt: -1 });

export default mongoose.models.WebhookEvent ||
  mongoose.model("WebhookEvent", webhookEventSchema);
