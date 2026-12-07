/**
 * Pure frontend payment checkout & verification state helpers.
 * Kept framework-agnostic so both React components and Node unit tests can execute them.
 */

function sanitizeClientPaymentError(err, fallback = "Unable to process payment. Please try again.") {
  const raw =
    typeof err === "string"
      ? err
      : err && typeof err.message === "string"
        ? err.message
        : "";

  if (!raw.trim()) return fallback;

  const scrubbed = raw
    .replace(/rzp_(?:test|live)_[A-Za-z0-9]+/gi, "[REDACTED_KEY]")
    .replace(/(?:sk|pk|whsec)_(?:test|live)?_[A-Za-z0-9]+/gi, "[REDACTED_SECRET]")
    .replace(/key_secret\s*[:=]\s*\S+/gi, "[REDACTED]")
    .replace(/webhook_secret\s*[:=]\s*\S+/gi, "[REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .trim();

  return scrubbed ? scrubbed.slice(0, 220) : fallback;
}

function getCheckoutMode({ eventFee = 0, isWaitlist = false, gatewayConfig = null, preferredMode = "razorpay" }) {
  const numericFee = Number(eventFee || 0);
  if (isWaitlist) return "waitlist";
  if (!Number.isFinite(numericFee) || numericFee <= 0) return "free";

  const razorpayReady = Boolean(
    gatewayConfig &&
      gatewayConfig.provider === "razorpay" &&
      gatewayConfig.configured &&
      gatewayConfig.keyId,
  );
  const manualAllowed = gatewayConfig?.manualFallbackEnabled !== false;

  if (preferredMode === "manual" && manualAllowed) {
    return "manual";
  }
  if (razorpayReady) {
    return "razorpay";
  }
  if (manualAllowed) {
    return "manual";
  }
  return "unavailable";
}

function createInitialPaymentUiState() {
  return {
    phase: "idle", // idle | creating_order | checkout_open | verifying_callback | pending_webhook | paid | failed | cancelled | timeout
    registrationId: null,
    accessToken: null,
    paymentId: null,
    orderId: null,
    amountMinor: 0,
    currency: "INR",
    message: "",
    error: "",
    canRetry: false,
  };
}

function reducePaymentUiState(state, action) {
  switch (action?.type) {
    case "ORDER_CREATING":
      return {
        ...state,
        phase: "creating_order",
        error: "",
        message: "Creating secure payment order...",
        canRetry: false,
      };
    case "ORDER_CREATED":
      return {
        ...state,
        phase: "checkout_open",
        registrationId: action.registrationId ?? state.registrationId,
        accessToken: action.accessToken ?? state.accessToken,
        paymentId: action.paymentId ?? state.paymentId,
        orderId: action.orderId ?? state.orderId,
        amountMinor: action.amountMinor ?? state.amountMinor,
        currency: action.currency || state.currency || "INR",
        message: "Complete checkout in the Razorpay window.",
        error: "",
        canRetry: false,
      };
    case "CALLBACK_VERIFYING":
      return {
        ...state,
        phase: "verifying_callback",
        message: "Verifying payment callback...",
        error: "",
        canRetry: false,
      };
    case "WEBHOOK_PENDING":
      return {
        ...state,
        phase: "pending_webhook",
        message: "Payment verification pending",
        error: "",
        canRetry: true,
      };
    case "PAYMENT_PAID":
      return {
        ...state,
        phase: "paid",
        message: "Payment verified and captured.",
        error: "",
        canRetry: false,
      };
    case "CHECKOUT_CANCELLED":
      return {
        ...state,
        phase: "cancelled",
        message: "Checkout was cancelled before payment completed.",
        error: "",
        canRetry: Boolean(state.registrationId),
      };
    case "CHECKOUT_TIMEOUT":
      return {
        ...state,
        phase: "timeout",
        message: "Payment verification timed out. You can check status or retry payment.",
        error: "",
        canRetry: Boolean(state.registrationId),
      };
    case "PAYMENT_FAILED":
      return {
        ...state,
        phase: "failed",
        message: "",
        error: sanitizeClientPaymentError(action.error, "Payment failed. Please retry."),
        canRetry: Boolean(state.registrationId || action.registrationId),
      };
    case "RESET_FOR_RETRY":
      return {
        ...state,
        phase: "idle",
        error: "",
        message: "",
        canRetry: false,
      };
    default:
      return state;
  }
}

function getPaymentStateDisplay(paymentState, options = {}) {
  const isFree = Boolean(options.isFree);
  if (isFree || paymentState === "not_required") {
    return {
      label: "Free Entry",
      badgeClass: "badge-approved",
      summary: "No payment is required for this event.",
    };
  }

  switch (paymentState) {
    case "paid":
      return {
        label: "Payment Verified",
        badgeClass: "badge-approved",
        summary: "Payment verified via gateway webhook. Organizer approval remains tracked separately.",
      };
    case "failed":
      return {
        label: "Payment Failed",
        badgeClass: "badge-rejected",
        summary: "Your last payment attempt failed. You can retry payment safely below.",
      };
    case "refunded":
      return {
        label: "Refunded",
        badgeClass: "pill-chip",
        summary: "This payment has been refunded. Entry pass issuance is disabled.",
      };
    case "disputed":
      return {
        label: "Disputed",
        badgeClass: "badge-rejected",
        summary: "This payment is currently under dispute. Entry pass issuance is suspended.",
      };
    case "manual_review":
      return {
        label: "Under Review",
        badgeClass: "badge-pending",
        summary: "Payment details are queued for organizer / reconciliation verification.",
      };
    case "pending":
    default:
      return {
        label: "Payment verification pending",
        badgeClass: "badge-pending",
        summary: "Payment verification pending. Once the verified gateway webhook arrives, your status updates automatically.",
      };
  }
}

module.exports = {
  sanitizeClientPaymentError,
  getCheckoutMode,
  createInitialPaymentUiState,
  reducePaymentUiState,
  getPaymentStateDisplay,
};
