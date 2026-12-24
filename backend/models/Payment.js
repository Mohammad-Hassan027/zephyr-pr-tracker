import mongoose from "mongoose";

export const PAYMENT_STATUSES = [
  "created",
  "checkout_started",
  "authorized",
  "captured",
  "failed",
  "cancelled",
  "refunded",
  "partially_refunded",
  "disputed",
  "reconciliation_required",
];

export const PAYMENT_PROVIDERS = ["razorpay", "stripe"];

export const REFUND_ATTEMPT_STATUSES = [
  "reserved",
  "provider_accepted",
  "applied",
  "failed",
  "reconciliation_required",
];

const paymentRefundAttemptSchema = new mongoose.Schema(
  {
    attemptId: { type: String, required: true, trim: true },
    amountMinor: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: REFUND_ATTEMPT_STATUSES,
      required: true,
      default: "reserved",
    },
    providerRefundId: { type: String, trim: true, default: null },
    reason: { type: String, default: "" },
    performedBy: { type: String, default: "system" },
    correlationId: { type: String, default: null },
    failureMessageSafe: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const paymentAuditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    performedBy: { type: String, default: "system" },
    source: { type: String, default: "system" },
    note: { type: String, default: null },
    correlationId: { type: String, default: null },
    providerEventId: { type: String, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: true },
);

const paymentSchema = new mongoose.Schema(
  {
    registrationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Registration",
      required: true,
    },
    clubId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Club",
      required: true,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true,
    },
    provider: {
      type: String,
      enum: PAYMENT_PROVIDERS,
      required: true,
      default: "razorpay",
    },
    providerOrderId: { type: String, trim: true, default: null },
    providerPaymentId: { type: String, trim: true, default: null },
    providerCustomerId: { type: String, trim: true, default: null },
    providerStatus: { type: String, trim: true, default: null },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      required: true,
      default: "created",
    },
    amountMinor: { type: Number, required: true, min: 0 },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: "INR",
    },
    amountReceivedMinor: { type: Number, default: null, min: 0 },
    receipt: { type: String, trim: true, default: null },
    idempotencyKey: { type: String, required: true, trim: true },
    attemptNumber: { type: Number, required: true, default: 1, min: 1 },
    metadataVersion: { type: Number, required: true, default: 1 },
    failureCode: { type: String, trim: true, default: null },
    failureMessageSafe: { type: String, trim: true, default: null },
    reconciliationReasonSafe: { type: String, trim: true, default: null },
    capturedAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    refundAmountMinor: { type: Number, default: 0, min: 0 },
    reservedRefundAmountMinor: { type: Number, default: 0, min: 0 },
    refundIds: { type: [String], default: [] },
    refundAttempts: { type: [paymentRefundAttemptSchema], default: [] },
    disputeId: { type: String, trim: true, default: null },
    disputeReasonSafe: { type: String, trim: true, default: null },
    lastWebhookEventId: { type: String, trim: true, default: null },
    lastProviderSyncAt: { type: Date, default: null },
    auditHistory: { type: [paymentAuditEntrySchema], default: [] },
  },
  { timestamps: true },
);

paymentSchema.index(
  { provider: 1, providerOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerOrderId: { $type: "string" } },
  },
);

paymentSchema.index(
  { provider: 1, providerPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerPaymentId: { $type: "string" } },
  },
);

paymentSchema.index({ idempotencyKey: 1 }, { unique: true });
paymentSchema.index({ registrationId: 1, attemptNumber: 1 }, { unique: true });
// At most one in-flight payment attempt per registration. Concurrent order
// creation loses the insert race and reuses the winner's order instead of
// opening a second Razorpay order.
paymentSchema.index(
  { registrationId: 1 },
  {
    name: "uniq_active_attempt_per_registration",
    unique: true,
    partialFilterExpression: {
      $or: [
        { status: "created" },
        { status: "checkout_started" },
        { status: "authorized" },
      ],
    },
  },
);
paymentSchema.index({ registrationId: 1, status: 1, createdAt: -1 });
paymentSchema.index({ clubId: 1, status: 1, updatedAt: -1 });
paymentSchema.index({ status: 1, updatedAt: 1 });

export default mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
