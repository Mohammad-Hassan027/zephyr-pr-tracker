import crypto from "node:crypto";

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

export const REGISTRATION_PAYMENT_STATES = [
  "not_required",
  "pending",
  "paid",
  "failed",
  "refunded",
  "disputed",
  "manual_review",
];

/**
 * Monotonic payment state transition graph.
 * Illegal downgrades (e.g. captured -> authorized, captured -> failed, refunded -> captured)
 * are explicitly disallowed.
 */
export const ALLOWED_PAYMENT_TRANSITIONS = {
  created: [
    "created",
    "checkout_started",
    "authorized",
    "captured",
    "failed",
    "cancelled",
    "reconciliation_required",
  ],
  checkout_started: [
    "checkout_started",
    "authorized",
    "captured",
    "failed",
    "cancelled",
    "reconciliation_required",
  ],
  authorized: [
    "authorized",
    "captured",
    "failed",
    "cancelled",
    "reconciliation_required",
  ],
  captured: [
    "captured",
    "partially_refunded",
    "refunded",
    "disputed",
    "reconciliation_required",
  ],
  partially_refunded: [
    "partially_refunded",
    "refunded",
    "disputed",
    "reconciliation_required",
  ],
  refunded: ["refunded", "disputed", "reconciliation_required"],
  disputed: ["disputed", "refunded", "captured", "reconciliation_required"],
  failed: ["failed", "reconciliation_required"],
  cancelled: ["cancelled", "reconciliation_required"],
  reconciliation_required: [
    "reconciliation_required",
    "checkout_started",
    "authorized",
    "captured",
    "failed",
    "cancelled",
    "partially_refunded",
    "refunded",
    "disputed",
  ],
};

export function canTransitionPaymentStatus(fromStatus, toStatus) {
  if (!fromStatus) return PAYMENT_STATUSES.includes(toStatus);
  const allowed = ALLOWED_PAYMENT_TRANSITIONS[fromStatus];
  if (!Array.isArray(allowed)) return false;
  return allowed.includes(toStatus);
}

export function isDowngradeIgnored(currentStatus, targetStatus) {
  if (
    ["captured", "partially_refunded", "refunded", "disputed"].includes(currentStatus) &&
    ["created", "checkout_started", "authorized", "failed", "cancelled"].includes(targetStatus)
  ) {
    return true;
  }
  if (currentStatus === "refunded" && targetStatus === "partially_refunded") {
    return true;
  }
  return false;
}

/**
 * Resolves the cumulative refunded amount for a payment, preferring the
 * provider's authoritative cumulative value and otherwise accruing deltas.
 *
 * @param {Object} input
 * @param {number} [input.currentRefundedMinor] - Already recorded cumulative refund
 * @param {number} [input.refundDeltaMinor] - Amount of this refund event
 * @param {number|null} [input.cumulativeRefundedMinor] - Provider cumulative amount, if known
 * @param {number} [input.paymentAmountMinor] - Original captured amount
 * @param {boolean} [input.applyDelta=true] - False when this refund was already recorded
 * @returns {{ totalRefundedMinor: number, isFullRefund: boolean }}
 */
export function computeRefundTotals({
  currentRefundedMinor = 0,
  refundDeltaMinor = 0,
  cumulativeRefundedMinor = null,
  paymentAmountMinor = 0,
  applyDelta = true,
} = {}) {
  const current = Math.max(0, Number(currentRefundedMinor) || 0);
  const parsedCumulative = Number(cumulativeRefundedMinor);
  const cumulative =
    Number.isFinite(parsedCumulative) && parsedCumulative > 0
      ? parsedCumulative
      : null;
  const delta = Math.max(0, Number(refundDeltaMinor) || 0);
  const total =
    cumulative !== null
      ? Math.max(current, cumulative)
      : applyDelta
        ? current + delta
        : current;
  const amount = Math.max(0, Number(paymentAmountMinor) || 0);
  return {
    totalRefundedMinor: total,
    isFullRefund: amount > 0 ? total >= amount : false,
  };
}

export function deriveRegistrationPaymentState(paymentStatus) {
  switch (paymentStatus) {
    case "captured":
    case "partially_refunded":
      return "paid";
    case "refunded":
      return "refunded";
    case "disputed":
      return "disputed";
    case "failed":
    case "cancelled":
      return "failed";
    case "reconciliation_required":
      return "manual_review";
    case "created":
    case "checkout_started":
    case "authorized":
    default:
      return "pending";
  }
}

export function isActivePaymentAttemptStatus(status) {
  return ["created", "checkout_started", "authorized"].includes(status);
}

export function isRetryEligiblePaymentStatus(status) {
  return ["failed", "cancelled"].includes(status);
}

export function isPaymentSettledStatus(status) {
  return ["captured", "partially_refunded", "refunded", "disputed"].includes(status);
}

export function toMinorUnits(amountMajor) {
  const num = Number(amountMajor);
  if (!Number.isFinite(num) || num < 0) {
    return 0;
  }
  return Math.round(num * 100);
}

export function fromMinorUnits(amountMinor) {
  const num = Number(amountMinor);
  if (!Number.isFinite(num) || num < 0) {
    return 0;
  }
  return Number((num / 100).toFixed(2));
}

export function sanitizeFailureMessage(rawMessage, fallback = "Payment could not be completed") {
  if (!rawMessage || typeof rawMessage !== "string") return fallback;
  const cleaned = rawMessage
    .replace(/rzp_(?:test|live)_[A-Za-z0-9]+/gi, "[REDACTED_KEY]")
    .replace(/(?:sk|pk|whsec)_(?:test|live)?_[A-Za-z0-9]+/gi, "[REDACTED_SECRET]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]")
    .replace(/\b\d{12,19}\b/g, "[REDACTED_NUMBER]")
    .replace(/[\r\n]+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 240);
}

export const MAX_REFUND_ATTEMPT_ID_LENGTH = 64;

/**
 * Validates and bounds a refund attempt correlation identifier before sending
 * it to a payment gateway or persisting it in redacted webhook payloads.
 *
 * @param {unknown} value
 * @returns {string|null}
 */
export function sanitizeRefundAttemptId(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/rzp_(?:test|live)_/i.test(trimmed)) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed.slice(0, MAX_REFUND_ATTEMPT_ID_LENGTH);
}

export function timingSafeHexEqual(receivedHex, expectedHex) {
  if (typeof receivedHex !== "string" || typeof expectedHex !== "string") {
    return false;
  }
  const normalizedReceived = receivedHex.trim().toLowerCase();
  const normalizedExpected = expectedHex.trim().toLowerCase();
  if (
    !normalizedReceived ||
    !normalizedExpected ||
    normalizedReceived.length !== normalizedExpected.length ||
    !/^[0-9a-f]+$/.test(normalizedReceived) ||
    !/^[0-9a-f]+$/.test(normalizedExpected)
  ) {
    return false;
  }
  const receivedBuf = Buffer.from(normalizedReceived, "hex");
  const expectedBuf = Buffer.from(normalizedExpected, "hex");
  if (receivedBuf.length !== expectedBuf.length || receivedBuf.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

export default {
  PAYMENT_STATUSES,
  REGISTRATION_PAYMENT_STATES,
  ALLOWED_PAYMENT_TRANSITIONS,
  canTransitionPaymentStatus,
  isDowngradeIgnored,
  deriveRegistrationPaymentState,
  isActivePaymentAttemptStatus,
  isRetryEligiblePaymentStatus,
  isPaymentSettledStatus,
  toMinorUnits,
  fromMinorUnits,
  sanitizeFailureMessage,
  sanitizeRefundAttemptId,
  timingSafeHexEqual,
};
