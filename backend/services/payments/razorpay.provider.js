import crypto from "node:crypto";
import Razorpay from "razorpay";
import { PaymentProvider } from "./payment.provider.js";
import { AppError, BadRequestError, ProviderError } from "../../utils/errors.js";
import {
  sanitizeFailureMessage,
  sanitizeRefundAttemptId,
  timingSafeHexEqual,
} from "./payment-state.js";

function readHeader(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") {
    return headers.get(name) || headers.get(name.toLowerCase()) || "";
  }
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(value) ? String(value[0] || "") : String(value || "");
    }
  }
  return "";
}

function mapRazorpayPaymentStatus(rawStatus, capturedFlag = false) {
  const status = String(rawStatus || "").toLowerCase();
  if (status === "captured" || (capturedFlag && status !== "refunded")) {
    return "captured";
  }
  if (status === "authorized") return "authorized";
  if (status === "failed") return "failed";
  if (status === "refunded") return "refunded";
  if (status === "created") return "checkout_started";
  return "checkout_started";
}

function normalizeRazorpayPaymentEntity(paymentEntity) {
  if (!paymentEntity || !paymentEntity.id) return null;
  const amountMinor = Number(paymentEntity.amount ?? 0);
  const amountRefundedMinor = Number(paymentEntity.amount_refunded ?? 0);
  const status = mapRazorpayPaymentStatus(
    paymentEntity.status,
    Boolean(paymentEntity.captured),
  );

  let normalizedStatus = status;
  if (amountRefundedMinor > 0 && amountRefundedMinor < amountMinor) {
    normalizedStatus = "partially_refunded";
  } else if (amountRefundedMinor > 0 && amountRefundedMinor >= amountMinor) {
    normalizedStatus = "refunded";
  }

  return {
    provider: "razorpay",
    providerOrderId: paymentEntity.order_id || null,
    providerPaymentId: paymentEntity.id,
    providerCustomerId: paymentEntity.customer_id || null,
    providerStatus: paymentEntity.status || null,
    status: normalizedStatus,
    amountMinor,
    amountRefundedMinor,
    currency: String(paymentEntity.currency || "INR").toUpperCase(),
    notes: paymentEntity.notes && typeof paymentEntity.notes === "object" ? paymentEntity.notes : {},
    failureCode: paymentEntity.error_code || null,
    failureMessageSafe: paymentEntity.error_description
      ? sanitizeFailureMessage(paymentEntity.error_description)
      : paymentEntity.error_reason
        ? sanitizeFailureMessage(paymentEntity.error_reason)
        : null,
    capturedAt:
      paymentEntity.captured || paymentEntity.status === "captured"
        ? new Date((paymentEntity.created_at || Math.floor(Date.now() / 1000)) * 1000)
        : null,
  };
}

export class RazorpayProvider extends PaymentProvider {
  constructor(options = {}) {
    super("razorpay");
    this.hasCustomFetch = Boolean(options.fetchImpl);
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.baseUrlOverride = options.baseUrl || null;
    this.keyIdOverride = options.keyId || null;
    this.keySecretOverride = options.keySecret || null;
    this.webhookSecretOverride = options.webhookSecret || null;
    this.previousWebhookSecretOverride = options.previousWebhookSecret || null;
  }

  _shouldUseSdk() {
    return (
      !this.hasCustomFetch &&
      !this.baseUrlOverride &&
      !process.env.RAZORPAY_API_BASE_URL
    );
  }

  _getSdkClient() {
    const { keyId, keySecret } = this._getCredentials();
    if (!keyId || !keySecret) {
      throw new AppError(
        "Razorpay gateway credentials are not configured on the server",
        503,
        "PAYMENT_PROVIDER_UNCONFIGURED",
      );
    }
    return new Razorpay({ key_id: keyId, key_secret: keySecret });
  }

  _mapGatewayError(err) {
    if (err instanceof TypeError || !err?.statusCode) {
      return new ProviderError(
        `Unable to reach payment gateway: ${sanitizeFailureMessage(err?.message, "network error")}`,
        { code: "RAZORPAY_NETWORK_ERROR" },
      );
    }
    const status = Number(err.statusCode || err.status || 500);
    const errCode = err?.error?.code || err?.code || "RAZORPAY_API_ERROR";
    const desc =
      err?.error?.description ||
      err?.error?.reason ||
      err?.message ||
      "Payment gateway error";
    if (status === 401) {
      return new AppError(
        `Razorpay authentication failed: ${sanitizeFailureMessage(desc)}`,
        401,
        "RAZORPAY_AUTH_FAILED",
      );
    }
    return new AppError(
      `Razorpay API error (${errCode}): ${sanitizeFailureMessage(desc)}`,
      500,
      "RAZORPAY_API_ERROR",
      { statusCode: status, providerCode: errCode },
    );
  }

  _getCredentials() {
    const keyId = (this.keyIdOverride ?? process.env.RAZORPAY_KEY_ID ?? "").trim();
    const keySecret = (this.keySecretOverride ?? process.env.RAZORPAY_KEY_SECRET ?? "").trim();
    const webhookSecret = (this.webhookSecretOverride ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? "").trim();
    const previousWebhookSecret = (
      this.previousWebhookSecretOverride ??
      process.env.RAZORPAY_WEBHOOK_SECRET_PREVIOUS ??
      ""
    ).trim();
    const mode = (process.env.RAZORPAY_MODE || (keyId.startsWith("rzp_live_") ? "live" : "test"))
      .trim()
      .toLowerCase();
    const baseUrl = (
      this.baseUrlOverride ||
      process.env.RAZORPAY_API_BASE_URL ||
      "https://api.razorpay.com/v1"
    ).replace(/\/+$/, "");

    return {
      keyId,
      keySecret,
      webhookSecret,
      previousWebhookSecret,
      mode,
      baseUrl,
    };
  }

  isConfigured() {
    const { keyId, keySecret } = this._getCredentials();
    return Boolean(keyId && keySecret);
  }

  isWebhookConfigured() {
    const { webhookSecret } = this._getCredentials();
    return Boolean(webhookSecret);
  }

  getPublicConfig() {
    const { keyId, mode } = this._getCredentials();
    return {
      provider: "razorpay",
      keyId: keyId || null,
      mode,
      currency: "INR",
      configured: this.isConfigured(),
    };
  }

  async _request(method, path, { body = null, headers = {} } = {}) {
    const { keyId, keySecret, baseUrl } = this._getCredentials();
    if (!keyId || !keySecret) {
      throw new AppError(
        "Razorpay gateway credentials are not configured on the server",
        503,
        "PAYMENT_PROVIDER_UNCONFIGURED",
      );
    }

    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
    const reqHeaders = {
      Authorization: authHeader,
      Accept: "application/json",
      ...headers,
    };

    const init = {
      method,
      headers: reqHeaders,
    };

    if (body !== null && body !== undefined) {
      reqHeaders["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await this.fetchImpl(`${baseUrl}${path}`, init);
    } catch (networkErr) {
      throw new ProviderError(
        `Unable to reach payment gateway: ${sanitizeFailureMessage(networkErr?.message, "network error")}`,
        { code: "RAZORPAY_NETWORK_ERROR" },
      );
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const desc = data?.error?.description || data?.error?.reason || `HTTP ${response.status}`;
      const errCode = data?.error?.code || "RAZORPAY_API_ERROR";
      if (response.status === 401) {
        throw new AppError(
          `Razorpay authentication failed: ${sanitizeFailureMessage(desc)}`,
          401,
          "RAZORPAY_AUTH_FAILED",
        );
      }
      throw new ProviderError(`Razorpay API rejected request (${errCode}): ${sanitizeFailureMessage(desc)}`, {
        statusCode: response.status,
        providerCode: errCode,
      });
    }

    return data;
  }

  async createPayment({ amountMinor, currency = "INR", receipt, notes = {}, idempotencyKey }) {
    const normalizedCurrency = String(currency || "INR").toUpperCase();
    const numericAmount = Number(amountMinor);
    if (!Number.isInteger(numericAmount) || numericAmount < 100) {
      throw new BadRequestError("Minimum payment amount is 100 paise (₹1.00)");
    }

    const orderPayload = {
      amount: numericAmount,
      currency: normalizedCurrency,
      receipt: String(receipt || "").slice(0, 40),
      payment_capture: 1,
      notes: {
        registrationId: String(notes.registrationId || ""),
        registrationPublicId: String(notes.registrationPublicId || ""),
        eventId: String(notes.eventId || ""),
        clubId: String(notes.clubId || ""),
        amountMinor: String(numericAmount),
        currency: normalizedCurrency,
        schemaVersion: String(notes.schemaVersion || "1"),
      },
    };

    let order;
    if (this._shouldUseSdk()) {
      try {
        const sdk = this._getSdkClient();
        order = await sdk.orders.create(orderPayload);
      } catch (sdkErr) {
        if (sdkErr instanceof AppError) throw sdkErr;
        throw this._mapGatewayError(sdkErr);
      }
    } else {
      order = await this._request("POST", "/orders", {
        body: orderPayload,
        headers: idempotencyKey ? { "X-Razorpay-Idempotency": idempotencyKey } : {},
      });
    }

    if (!order || !order.id) {
      throw new ProviderError("Razorpay order creation returned no order ID");
    }

    return {
      provider: "razorpay",
      providerOrderId: order.id,
      amountMinor: Number(order.amount ?? numericAmount),
      currency: String(order.currency || normalizedCurrency).toUpperCase(),
      providerStatus: order.status || "created",
      status: "checkout_started",
      receipt: order.receipt || orderPayload.receipt,
    };
  }

  async verifyBrowserCallback({
    dbOrderId,
    submittedOrderId,
    paymentId,
    signature,
    expectedAmountMinor,
    expectedCurrency = "INR",
  }) {
    const { keySecret } = this._getCredentials();
    if (!keySecret) {
      throw new AppError(
        "Razorpay gateway credentials are not configured on the server",
        503,
        "PAYMENT_PROVIDER_UNCONFIGURED",
      );
    }

    if (!dbOrderId || typeof dbOrderId !== "string") {
      throw new BadRequestError("Stored payment order ID is missing");
    }

    if (!paymentId || typeof paymentId !== "string" || !signature || typeof signature !== "string") {
      throw new BadRequestError("razorpay_payment_id and razorpay_signature are required");
    }

    if (submittedOrderId && String(submittedOrderId).trim() !== dbOrderId) {
      throw new BadRequestError("Submitted order ID does not match stored order ID");
    }

    // Always compute the HMAC using the order_id stored in MongoDB, never untrusted input
    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(`${dbOrderId}|${String(paymentId).trim()}`)
      .digest("hex");

    if (!timingSafeHexEqual(signature, expectedSignature)) {
      throw new AppError("Invalid payment callback signature", 400, "INVALID_PAYMENT_SIGNATURE");
    }

    const snapshot = await this.fetchPayment(String(paymentId).trim());

    if (snapshot.providerOrderId && snapshot.providerOrderId !== dbOrderId) {
      throw new AppError(
        "Payment does not belong to the stored order",
        400,
        "ORDER_PAYMENT_MISMATCH",
      );
    }

    if (
      typeof expectedAmountMinor === "number" &&
      snapshot.amountMinor !== expectedAmountMinor
    ) {
      throw new AppError(
        "Payment amount mismatch detected during callback verification",
        409,
        "PAYMENT_AMOUNT_MISMATCH",
      );
    }

    if (
      expectedCurrency &&
      snapshot.currency !== String(expectedCurrency).toUpperCase()
    ) {
      throw new AppError(
        "Payment currency mismatch detected during callback verification",
        409,
        "PAYMENT_CURRENCY_MISMATCH",
      );
    }

    return snapshot;
  }

  verifyWebhook(rawBodyBuffer, headers) {
    if (!Buffer.isBuffer(rawBodyBuffer) || rawBodyBuffer.length === 0) {
      throw new BadRequestError("Webhook body must be a non-empty raw buffer");
    }

    const { webhookSecret, previousWebhookSecret } = this._getCredentials();
    if (!webhookSecret) {
      throw new AppError(
        "Razorpay webhook secret is not configured",
        503,
        "WEBHOOK_SECRET_UNCONFIGURED",
      );
    }

    const signature = readHeader(headers, "x-razorpay-signature").trim();
    if (!signature) {
      throw new AppError("Missing X-Razorpay-Signature header", 400, "MISSING_WEBHOOK_SIGNATURE");
    }

    const candidateSecrets = [webhookSecret];
    if (previousWebhookSecret && previousWebhookSecret !== webhookSecret) {
      candidateSecrets.push(previousWebhookSecret);
    }

    const signatureValid = candidateSecrets.some((secret) => {
      const expected = crypto
        .createHmac("sha256", secret)
        .update(rawBodyBuffer)
        .digest("hex");
      return timingSafeHexEqual(signature, expected);
    });

    if (!signatureValid) {
      throw new AppError("Invalid Razorpay webhook signature", 400, "INVALID_WEBHOOK_SIGNATURE");
    }

    let payload;
    try {
      payload = JSON.parse(rawBodyBuffer.toString("utf8"));
    } catch {
      throw new BadRequestError("Malformed Razorpay webhook JSON payload");
    }

    if (!payload || typeof payload !== "object" || !payload.event) {
      throw new BadRequestError("Invalid Razorpay webhook payload structure");
    }

    const toleranceSeconds = Number(process.env.PAYMENT_WEBHOOK_TOLERANCE_SECONDS || 0);
    if (toleranceSeconds > 0 && payload.created_at) {
      const createdAtSec = Number(payload.created_at);
      const nowSec = Math.floor(Date.now() / 1000);
      if (Number.isFinite(createdAtSec) && Math.abs(nowSec - createdAtSec) > toleranceSeconds) {
        throw new AppError("Webhook timestamp outside configured tolerance", 400, "STALE_WEBHOOK_TIMESTAMP");
      }
    }

    const headerEventId = readHeader(headers, "x-razorpay-event-id").trim();
    if (!headerEventId) {
      throw new BadRequestError("Missing x-razorpay-event-id header");
    }

    const payloadHash = crypto
      .createHash("sha256")
      .update(rawBodyBuffer)
      .digest("hex");

    return {
      provider: "razorpay",
      providerEventId: headerEventId,
      eventType: String(payload.event),
      signatureVerified: true,
      payloadHash,
      payload,
    };
  }

  async fetchPayment(providerPaymentId) {
    if (!providerPaymentId) {
      throw new BadRequestError("providerPaymentId is required");
    }
    const id = String(providerPaymentId).trim();
    let entity;
    if (this._shouldUseSdk()) {
      try {
        entity = await this._getSdkClient().payments.fetch(id);
      } catch (sdkErr) {
        if (sdkErr instanceof AppError) throw sdkErr;
        throw this._mapGatewayError(sdkErr);
      }
    } else {
      entity = await this._request("GET", `/payments/${encodeURIComponent(id)}`);
    }
    return normalizeRazorpayPaymentEntity(entity);
  }

  async fetchOrder(providerOrderId) {
    if (!providerOrderId) {
      throw new BadRequestError("providerOrderId is required");
    }
    const id = String(providerOrderId).trim();
    let order;
    if (this._shouldUseSdk()) {
      try {
        order = await this._getSdkClient().orders.fetch(id);
      } catch (sdkErr) {
        if (sdkErr instanceof AppError) throw sdkErr;
        throw this._mapGatewayError(sdkErr);
      }
    } else {
      order = await this._request("GET", `/orders/${encodeURIComponent(id)}`);
    }
    return {
      provider: "razorpay",
      providerOrderId: order.id,
      amountMinor: Number(order.amount ?? 0),
      amountPaidMinor: Number(order.amount_paid ?? 0),
      amountDueMinor: Number(order.amount_due ?? 0),
      currency: String(order.currency || "INR").toUpperCase(),
      providerStatus: order.status || null,
      notes: order.notes && typeof order.notes === "object" ? order.notes : {},
      receipt: order.receipt || null,
    };
  }

  async fetchOrderPayments(providerOrderId) {
    if (!providerOrderId) {
      throw new BadRequestError("providerOrderId is required");
    }
    const id = String(providerOrderId).trim();
    let data;
    if (this._shouldUseSdk()) {
      try {
        data = await this._getSdkClient().orders.fetchPayments(id);
      } catch (sdkErr) {
        if (sdkErr instanceof AppError) throw sdkErr;
        throw this._mapGatewayError(sdkErr);
      }
    } else {
      data = await this._request("GET", `/orders/${encodeURIComponent(id)}/payments`);
    }
    const items = Array.isArray(data?.items) ? data.items : [];
    return items.map(normalizeRazorpayPaymentEntity).filter(Boolean);
  }

  async fetchPaymentRefunds(providerPaymentId) {
    if (!providerPaymentId) {
      throw new BadRequestError("providerPaymentId is required");
    }
    const id = String(providerPaymentId).trim();
    const pageSize = 100;
    const refundsById = new Map();

    for (let skip = 0; ; ) {
      let data;
      if (this._shouldUseSdk()) {
        try {
          data = await this._getSdkClient().payments.fetchMultipleRefund(id, {
            count: pageSize,
            skip,
          });
        } catch (sdkErr) {
          if (sdkErr instanceof AppError) throw sdkErr;
          throw this._mapGatewayError(sdkErr);
        }
      } else {
        data = await this._request(
          "GET",
          "/payments/" + encodeURIComponent(id) + "/refunds?count=" + pageSize + "&skip=" + skip,
        );
      }

      const items = Array.isArray(data?.items) ? data.items : [];
      if (items.length === 0) break;

      let foundNewRefund = false;
      for (const refund of items) {
        if (!refund || !refund.id) continue;
        const refundId = String(refund.id);
        if (!refundsById.has(refundId)) {
          foundNewRefund = true;
        }
        refundsById.set(refundId, refund);
      }

      if (items.length < pageSize || !foundNewRefund) break;
      skip += items.length;
    }

    return [...refundsById.values()].map((refund) => ({
      provider: "razorpay",
      refundId: refund.id,
      providerPaymentId: refund.payment_id || id,
      amountMinor: Number(refund.amount ?? 0),
      currency: String(refund.currency || "INR").toUpperCase(),
      status: refund.status || "processed",
      notes:
        refund.notes && typeof refund.notes === "object" ? refund.notes : {},
      occurredAt: refund.created_at
        ? new Date(Number(refund.created_at) * 1000)
        : new Date(),
    }));
  }
  normalizeEvent(verifiedWebhook) {
    const payload = verifiedWebhook?.payload || {};
    const eventType = String(verifiedWebhook?.eventType || payload.event || "");
    const providerEventId = verifiedWebhook?.providerEventId || null;

    const paymentEntity = payload?.payload?.payment?.entity || null;
    const orderEntity = payload?.payload?.order?.entity || null;
    const refundEntity = payload?.payload?.refund?.entity || null;
    const disputeEntity = payload?.payload?.dispute?.entity || null;

    const occurredAt = payload.created_at
      ? new Date(Number(payload.created_at) * 1000)
      : new Date();

    switch (eventType) {
      case "payment.authorized": {
        if (!paymentEntity) return [];
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity.order_id || null,
            providerPaymentId: paymentEntity.id || null,
            providerStatus: paymentEntity.status || "authorized",
            targetStatus: "authorized",
            amountMinor: Number(paymentEntity.amount ?? 0),
            currency: String(paymentEntity.currency || "INR").toUpperCase(),
            notes: paymentEntity.notes || {},
            occurredAt,
            requiresAuthoritativeFetch: false,
          },
        ];
      }
      case "payment.captured": {
        if (!paymentEntity) return [];
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity.order_id || null,
            providerPaymentId: paymentEntity.id || null,
            providerStatus: paymentEntity.status || "captured",
            targetStatus: "captured",
            amountMinor: Number(paymentEntity.amount ?? 0),
            currency: String(paymentEntity.currency || "INR").toUpperCase(),
            notes: paymentEntity.notes || {},
            occurredAt,
            requiresAuthoritativeFetch: true,
          },
        ];
      }
      case "order.paid": {
        if (!orderEntity && !paymentEntity) return [];
        const amountMinor = Number(
          paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount ?? 0,
        );
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: orderEntity?.id || paymentEntity?.order_id || null,
            providerPaymentId: paymentEntity?.id || null,
            providerStatus: orderEntity?.status || "paid",
            targetStatus: "captured",
            amountMinor,
            currency: String(
              paymentEntity?.currency || orderEntity?.currency || "INR",
            ).toUpperCase(),
            notes: paymentEntity?.notes || orderEntity?.notes || {},
            occurredAt,
            requiresAuthoritativeFetch: true,
          },
        ];
      }
      case "payment.failed": {
        if (!paymentEntity) return [];
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity.order_id || null,
            providerPaymentId: paymentEntity.id || null,
            providerStatus: paymentEntity.status || "failed",
            targetStatus: "failed",
            amountMinor: Number(paymentEntity.amount ?? 0),
            currency: String(paymentEntity.currency || "INR").toUpperCase(),
            notes: paymentEntity.notes || {},
            failureCode: paymentEntity.error_code || "PAYMENT_FAILED",
            failureMessageSafe: sanitizeFailureMessage(
              paymentEntity.error_description || paymentEntity.error_reason,
              "Payment failed at gateway",
            ),
            occurredAt,
            requiresAuthoritativeFetch: false,
          },
        ];
      }
      case "refund.created":
      case "refund.processed": {
        if (!refundEntity && !paymentEntity) return [];
        const refundAmountMinor = Number(refundEntity?.amount ?? 0);
        const totalPaymentAmount = Number(paymentEntity?.amount ?? 0);
        const cumulativeRefundedMinor =
          paymentEntity?.amount_refunded !== undefined &&
          paymentEntity?.amount_refunded !== null
            ? Number(paymentEntity.amount_refunded)
            : null;
        const totalRefunded = cumulativeRefundedMinor ?? refundAmountMinor;
        const isPartial =
          totalPaymentAmount > 0 && totalRefunded > 0 && totalRefunded < totalPaymentAmount;
        const refundAttemptId =
          sanitizeRefundAttemptId(refundEntity?.notes?.attemptId) ||
          sanitizeRefundAttemptId(paymentEntity?.notes?.attemptId) ||
          null;
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity?.order_id || null,
            providerPaymentId: refundEntity?.payment_id || paymentEntity?.id || null,
            refundId: refundEntity?.id || null,
            refundAttemptId,
            providerStatus: refundEntity?.status || "processed",
            targetStatus: isPartial ? "partially_refunded" : "refunded",
            amountMinor: totalPaymentAmount || refundAmountMinor,
            refundAmountMinor: totalRefunded,
            refundDeltaMinor: refundAmountMinor,
            refundCumulativeMinor: cumulativeRefundedMinor,
            currency: String(
              refundEntity?.currency || paymentEntity?.currency || "INR",
            ).toUpperCase(),
            notes: refundEntity?.notes || paymentEntity?.notes || {},
            occurredAt,
            requiresAuthoritativeFetch: false,
          },
        ];
      }
      case "refund.failed": {
        if (!refundEntity && !paymentEntity) return [];
        const refundAttemptId =
          sanitizeRefundAttemptId(refundEntity?.notes?.attemptId) ||
          sanitizeRefundAttemptId(paymentEntity?.notes?.attemptId) ||
          null;
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity?.order_id || null,
            providerPaymentId: refundEntity?.payment_id || paymentEntity?.id || null,
            refundId: refundEntity?.id || null,
            refundAttemptId,
            providerStatus: refundEntity?.status || "failed",
            targetStatus: "refund_failed_audit",
            amountMinor: Number(refundEntity?.amount ?? paymentEntity?.amount ?? 0),
            currency: String(
              refundEntity?.currency || paymentEntity?.currency || "INR",
            ).toUpperCase(),
            notes: refundEntity?.notes || paymentEntity?.notes || {},
            failureCode: "REFUND_FAILED",
            failureMessageSafe: "Refund failed at gateway",
            occurredAt,
            requiresAuthoritativeFetch: false,
          },
        ];
      }
      case "payment.dispute.created": {
        if (!disputeEntity && !paymentEntity) return [];
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity?.order_id || null,
            providerPaymentId: disputeEntity?.payment_id || paymentEntity?.id || null,
            disputeId: disputeEntity?.id || null,
            providerStatus: disputeEntity?.status || "open",
            targetStatus: "disputed",
            amountMinor: Number(disputeEntity?.amount ?? paymentEntity?.amount ?? 0),
            currency: String(
              disputeEntity?.currency || paymentEntity?.currency || "INR",
            ).toUpperCase(),
            notes: paymentEntity?.notes || {},
            disputeReasonSafe: sanitizeFailureMessage(
              disputeEntity?.reason_code || disputeEntity?.phase,
              "Payment disputed by cardholder/bank",
            ),
            occurredAt,
            requiresAuthoritativeFetch: false,
          },
        ];
      }
      case "payment.dispute.won":
      case "payment.dispute.closed": {
        if (!disputeEntity && !paymentEntity) return [];
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity?.order_id || null,
            providerPaymentId: disputeEntity?.payment_id || paymentEntity?.id || null,
            disputeId: disputeEntity?.id || null,
            providerStatus: disputeEntity?.status || "won",
            targetStatus: "captured",
            disputeResolved: true,
            amountMinor: Number(disputeEntity?.amount ?? paymentEntity?.amount ?? 0),
            currency: String(
              disputeEntity?.currency || paymentEntity?.currency || "INR",
            ).toUpperCase(),
            notes: paymentEntity?.notes || {},
            occurredAt,
            requiresAuthoritativeFetch: false,
          },
        ];
      }
      case "payment.dispute.lost": {
        if (!disputeEntity && !paymentEntity) return [];
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            providerOrderId: paymentEntity?.order_id || null,
            providerPaymentId: disputeEntity?.payment_id || paymentEntity?.id || null,
            disputeId: disputeEntity?.id || null,
            providerStatus: disputeEntity?.status || "lost",
            targetStatus: "reconciliation_required",
            disputeResolved: true,
            amountMinor: Number(disputeEntity?.amount ?? paymentEntity?.amount ?? 0),
            currency: String(
              disputeEntity?.currency || paymentEntity?.currency || "INR",
            ).toUpperCase(),
            notes: paymentEntity?.notes || {},
            disputeReasonSafe: sanitizeFailureMessage(
              disputeEntity?.reason_code || disputeEntity?.phase,
              "Payment dispute lost; manual reconciliation required",
            ),
            occurredAt,
            requiresAuthoritativeFetch: false,
          },
        ];
      }
      default:
        return [
          {
            eventType,
            provider: "razorpay",
            providerEventId,
            targetStatus: "ignored",
            occurredAt,
          },
        ];
    }
  }

  async refund({ providerPaymentId, amountMinor, notes = {}, speed = "normal" }) {
    if (!providerPaymentId) {
      throw new BadRequestError("providerPaymentId is required for refund");
    }
    const body = { speed };
    if (amountMinor !== undefined && amountMinor !== null) {
      const numeric = Number(amountMinor);
      if (!Number.isInteger(numeric) || numeric <= 0) {
        throw new BadRequestError("Refund amountMinor must be a positive integer");
      }
      body.amount = numeric;
    }
    if (notes && typeof notes === "object") {
      const attemptId = sanitizeRefundAttemptId(notes.attemptId);
      body.notes = {
        reason: String(notes.reason || "").slice(0, 200),
        performedBy: String(notes.performedBy || ""),
        ...(attemptId ? { attemptId } : {}),
      };
    }

    const id = String(providerPaymentId).trim();
    let res;
    if (this._shouldUseSdk()) {
      try {
        res = await this._getSdkClient().payments.refund(id, body);
      } catch (sdkErr) {
        if (sdkErr instanceof AppError) throw sdkErr;
        throw this._mapGatewayError(sdkErr);
      }
    } else {
      res = await this._request(
        "POST",
        `/payments/${encodeURIComponent(id)}/refund`,
        { body },
      );
    }

    return {
      provider: "razorpay",
      refundId: res.id,
      providerPaymentId: res.payment_id || providerPaymentId,
      amountMinor: Number(res.amount ?? amountMinor ?? 0),
      currency: String(res.currency || "INR").toUpperCase(),
      status: res.status || "processed",
    };
  }
}

export const razorpayProvider = new RazorpayProvider();
export default razorpayProvider;
