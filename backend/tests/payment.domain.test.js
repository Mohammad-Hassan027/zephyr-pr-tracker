/**
 * payment.domain.test.js
 *
 * Hermetic unit tests for payment state machine, Razorpay signature verification,
 * raw-body webhook validation, secret rotation, redaction, and event normalization.
 */

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  canTransitionPaymentStatus,
  computeRefundTotals,
  deriveRegistrationPaymentState,
  isDowngradeIgnored,
  MAX_REFUND_ATTEMPT_ID_LENGTH,
  sanitizeFailureMessage,
  sanitizeRefundAttemptId,
  timingSafeHexEqual,
  toMinorUnits,
  fromMinorUnits,
} from "../services/payments/payment-state.js";
import { RazorpayProvider } from "../services/payments/razorpay.provider.js";
import { redactForPaymentLog, redactWebhookPayload } from "../services/payments/payment-logger.js";

function signRazorpayWebhook(rawBody, secret) {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

function signRazorpayCallback(orderId, paymentId, secret) {
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

test("Payment Domain Unit Tests", async (t) => {
  await t.test("monotonic payment state transitions reject illegal downgrades", () => {
    assert.equal(canTransitionPaymentStatus("created", "checkout_started"), true);
    assert.equal(canTransitionPaymentStatus("checkout_started", "authorized"), true);
    assert.equal(canTransitionPaymentStatus("authorized", "captured"), true);
    assert.equal(canTransitionPaymentStatus("captured", "refunded"), true);
    assert.equal(canTransitionPaymentStatus("captured", "partially_refunded"), true);
    assert.equal(canTransitionPaymentStatus("captured", "disputed"), true);

    assert.equal(canTransitionPaymentStatus("captured", "authorized"), false);
    assert.equal(canTransitionPaymentStatus("captured", "failed"), false);
    assert.equal(canTransitionPaymentStatus("refunded", "captured"), false);
    assert.equal(canTransitionPaymentStatus("failed", "captured"), false);

    assert.equal(isDowngradeIgnored("captured", "authorized"), true);
    assert.equal(isDowngradeIgnored("captured", "failed"), true);
    assert.equal(isDowngradeIgnored("authorized", "captured"), false);
  });

  await t.test("derives registration paymentState and converts minor units accurately", () => {
    assert.equal(deriveRegistrationPaymentState("captured"), "paid");
    assert.equal(deriveRegistrationPaymentState("partially_refunded"), "paid");
    assert.equal(deriveRegistrationPaymentState("refunded"), "refunded");
    assert.equal(deriveRegistrationPaymentState("disputed"), "disputed");
    assert.equal(deriveRegistrationPaymentState("failed"), "failed");
    assert.equal(deriveRegistrationPaymentState("reconciliation_required"), "manual_review");
    assert.equal(deriveRegistrationPaymentState("authorized"), "pending");

    assert.equal(toMinorUnits(150), 15000);
    assert.equal(toMinorUnits(99.5), 9950);
    assert.equal(fromMinorUnits(15000), 150);
  });

  await t.test("timingSafeHexEqual safely validates lengths and hex encoding", () => {
    const a = "a".repeat(64);
    const b = "a".repeat(64);
    const c = "b".repeat(64);
    assert.equal(timingSafeHexEqual(a, b), true);
    assert.equal(timingSafeHexEqual(a, c), false);
    assert.equal(timingSafeHexEqual("short", a), false);
    assert.equal(timingSafeHexEqual("zzzz".repeat(16), a), false);
    assert.equal(timingSafeHexEqual(null, a), false);
  });

  await t.test("Razorpay callback signature uses DB order ID and rejects tampering", async () => {
    const keySecret = "rzp_test_secret_123456";
    const provider = new RazorpayProvider({
      keyId: "rzp_test_key_123",
      keySecret,
      webhookSecret: "whsec_test_123",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id: "pay_123",
          order_id: "order_db_123",
          status: "captured",
          captured: true,
          amount: 15000,
          currency: "INR",
        }),
      }),
    });

    const validSig = signRazorpayCallback("order_db_123", "pay_123", keySecret);
    const snapshot = await provider.verifyBrowserCallback({
      dbOrderId: "order_db_123",
      submittedOrderId: "order_db_123",
      paymentId: "pay_123",
      signature: validSig,
      expectedAmountMinor: 15000,
      expectedCurrency: "INR",
    });

    assert.equal(snapshot.providerPaymentId, "pay_123");
    assert.equal(snapshot.amountMinor, 15000);

    await assert.rejects(
      () =>
        provider.verifyBrowserCallback({
          dbOrderId: "order_db_123",
          submittedOrderId: "order_db_123",
          paymentId: "pay_123",
          signature: signRazorpayCallback("order_forged", "pay_123", keySecret),
          expectedAmountMinor: 15000,
          expectedCurrency: "INR",
        }),
      (err) => err.code === "INVALID_PAYMENT_SIGNATURE",
    );
  });

  await t.test("Razorpay raw-body webhook verification enforces exact bytes and supports secret rotation", () => {
    const activeSecret = "whsec_active_new";
    const prevSecret = "whsec_previous_old";
    const provider = new RazorpayProvider({
      keyId: "rzp_test_key",
      keySecret: "rzp_test_sec",
      webhookSecret: activeSecret,
      previousWebhookSecret: prevSecret,
    });

    const rawString = '{"event":"payment.captured","created_at":1790000000,"payload":{"payment":{"entity":{"id":"pay_1","order_id":"order_1","amount":10000,"currency":"INR","status":"captured","captured":true}}}}';
    const rawBuf = Buffer.from(rawString, "utf8");

    const verifiedActive = provider.verifyWebhook(rawBuf, {
      "x-razorpay-signature": signRazorpayWebhook(rawBuf, activeSecret),
      "x-razorpay-event-id": "evt_active_1",
    });
    assert.equal(verifiedActive.providerEventId, "evt_active_1");
    assert.equal(verifiedActive.signatureVerified, true);

    // Rotation: previous secret continues to validate during retry window
    const verifiedPrevious = provider.verifyWebhook(rawBuf, {
      "x-razorpay-signature": signRazorpayWebhook(rawBuf, prevSecret),
      "x-razorpay-event-id": "evt_prev_1",
    });
    assert.equal(verifiedPrevious.providerEventId, "evt_prev_1");

    // Re-serialized JSON with whitespace changes must fail HMAC check
    const reserializedBuf = Buffer.from(JSON.stringify(JSON.parse(rawString), null, 2), "utf8");
    assert.throws(
      () =>
        provider.verifyWebhook(reserializedBuf, {
          "x-razorpay-signature": signRazorpayWebhook(rawBuf, activeSecret),
          "x-razorpay-event-id": "evt_tampered_1",
        }),
      (err) => err.code === "INVALID_WEBHOOK_SIGNATURE",
    );
  });

  await t.test("normalizes Razorpay webhook events and redacts sensitive fields", () => {
    const provider = new RazorpayProvider({
      keyId: "rzp_test_key",
      keySecret: "rzp_test_sec",
      webhookSecret: "whsec_test",
    });

    const payload = {
      event: "payment.captured",
      created_at: 1790000000,
      payload: {
        payment: {
          entity: {
            id: "pay_norm_1",
            order_id: "order_norm_1",
            amount: 15000,
            currency: "INR",
            status: "captured",
            captured: true,
            email: "secret-student@example.com",
            contact: "+919999999999",
            vpa: "user@upi",
            notes: {
              registrationId: "reg_1",
              eventId: "evt_1",
              clubId: "club_1",
            },
          },
        },
      },
    };

    const redacted = redactWebhookPayload(payload);
    assert.equal(redacted.payment.email, undefined);
    assert.equal(redacted.payment.contact, undefined);
    assert.equal(redacted.payment.vpa, undefined);
    assert.equal(redacted.payment.id, "pay_norm_1");

    const logSafe = redactForPaymentLog({
      signature: "abc123",
      secret: "rzp_test_secret",
      nested: { email: "a@b.com", ok: "yes" },
    });
    assert.equal(logSafe.signature, "[REDACTED]");
    assert.equal(logSafe.secret, "[REDACTED]");
    assert.equal(logSafe.nested.email, "[REDACTED]");
    assert.equal(logSafe.nested.ok, "yes");

    assert.equal(
      sanitizeFailureMessage("Auth failed for rzp_test_Secret123 test@example.com"),
      "Auth failed for [REDACTED_KEY] [REDACTED_EMAIL]",
    );

    const normalized = provider.normalizeEvent({
      provider: "razorpay",
      providerEventId: "evt_norm_1",
      eventType: "payment.captured",
      payload,
    });
    assert.equal(normalized.length, 1);
    assert.equal(normalized[0].targetStatus, "captured");
    assert.equal(normalized[0].amountMinor, 15000);
  });

  await t.test("preserves cumulative refunded amounts and classifies full refunds", () => {
    const payload = {
      event: "refund.created",
      created_at: 1790000000,
      payload: {
        payment: {
          entity: {
            id: "pay_refund_1",
            order_id: "order_refund_1",
            amount: 15000,
            amount_refunded: 15000,
            currency: "INR",
            status: "captured",
          },
        },
        refund: {
          entity: {
            id: "rfnd_2",
            payment_id: "pay_refund_1",
            amount: 5000,
            currency: "INR",
            status: "processed",
          },
        },
      },
    };

    // Cumulative provider value survives redaction (needed by the webhook worker).
    const redacted = redactWebhookPayload(payload);
    assert.equal(redacted.payment.amount_refunded, 15000);

    const provider = new RazorpayProvider({
      keyId: "rzp_test_key",
      keySecret: "rzp_test_sec",
      webhookSecret: "whsec_test",
    });
    const [refundEvent] = provider.normalizeEvent({
      provider: "razorpay",
      providerEventId: "evt_refund_2",
      eventType: "refund.created",
      payload,
    });
    assert.equal(refundEvent.refundCumulativeMinor, 15000);
    assert.equal(refundEvent.refundDeltaMinor, 5000);

    // Two 5000 deltas on a 15000 payment are not yet a full refund.
    assert.deepEqual(
      computeRefundTotals({
        currentRefundedMinor: 5000,
        refundDeltaMinor: 5000,
        paymentAmountMinor: 15000,
      }),
      { totalRefundedMinor: 10000, isFullRefund: false },
    );

    // A known cumulative value wins over delta accrual and detects the full refund.
    assert.deepEqual(
      computeRefundTotals({
        currentRefundedMinor: 5000,
        cumulativeRefundedMinor: 15000,
        paymentAmountMinor: 15000,
      }),
      { totalRefundedMinor: 15000, isFullRefund: true },
    );

    // A replayed refund must not accrue its delta twice.
    assert.deepEqual(
      computeRefundTotals({
        currentRefundedMinor: 5000,
        refundDeltaMinor: 5000,
        paymentAmountMinor: 15000,
        applyDelta: false,
      }),
      { totalRefundedMinor: 5000, isFullRefund: false },
    );
  });

  await t.test("preserves safe bounded attemptId across refund notes, redaction, and normalization", async () => {
    assert.equal(sanitizeRefundAttemptId("refatt_abc-123:1"), "refatt_abc-123:1");
    assert.equal(
      sanitizeRefundAttemptId("a".repeat(120)).length,
      MAX_REFUND_ATTEMPT_ID_LENGTH,
    );
    assert.equal(sanitizeRefundAttemptId("rzp_live_secretvalue"), null);
    assert.equal(sanitizeRefundAttemptId("bad\nattempt id"), null);
    assert.equal(sanitizeRefundAttemptId("   "), null);

    let capturedBody = null;
    const provider = new RazorpayProvider({
      keyId: "rzp_test_key",
      keySecret: "rzp_test_sec",
      webhookSecret: "whsec_test",
      fetchImpl: async (_url, init) => {
        capturedBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "rfnd_corr_1",
            payment_id: "pay_corr_1",
            amount: 5000,
            currency: "INR",
            status: "processed",
            notes: capturedBody.notes,
          }),
        };
      },
    });

    const overlongId = `refatt_${"x".repeat(100)}`;
    await provider.refund({
      providerPaymentId: "pay_corr_1",
      amountMinor: 5000,
      notes: {
        reason: "Correlation check",
        performedBy: "ADMIN",
        attemptId: overlongId,
      },
    });
    assert.equal(
      capturedBody.notes.attemptId,
      overlongId.slice(0, MAX_REFUND_ATTEMPT_ID_LENGTH),
    );

    const payload = {
      event: "refund.processed",
      created_at: 1700000000,
      payload: {
        refund: {
          entity: {
            id: "rfnd_corr_1",
            payment_id: "pay_corr_1",
            amount: 5000,
            currency: "INR",
            status: "processed",
            notes: {
              reason: "should be dropped by redaction",
              attemptId: "refatt_valid_001",
            },
          },
        },
        payment: {
          entity: {
            id: "pay_corr_1",
            order_id: "order_corr_1",
            amount: 15000,
            amount_refunded: 5000,
            currency: "INR",
            status: "captured",
          },
        },
      },
    };

    const redacted = redactWebhookPayload(payload);
    assert.equal(redacted.refund.notes.attemptId, "refatt_valid_001");
    assert.equal(redacted.refund.notes.reason, undefined);

    const unsafeRedacted = redactWebhookPayload({
      event: "refund.processed",
      payload: {
        refund: {
          entity: {
            id: "rfnd_corr_bad",
            payment_id: "pay_corr_1",
            amount: 5000,
            currency: "INR",
            status: "processed",
            notes: { attemptId: "rzp_live_should_not_leak" },
          },
        },
      },
    });
    assert.equal(unsafeRedacted.refund.notes.attemptId, undefined);

    const [normalized] = provider.normalizeEvent({
      provider: "razorpay",
      providerEventId: "evt_corr_1",
      eventType: "refund.processed",
      payload: {
        event: "refund.processed",
        payload: {
          refund: { entity: redacted.refund },
          payment: { entity: redacted.payment },
        },
      },
    });
    assert.equal(normalized.refundAttemptId, "refatt_valid_001");

    const [normalizedFailed] = provider.normalizeEvent({
      provider: "razorpay",
      providerEventId: "evt_corr_fail_1",
      eventType: "refund.failed",
      payload: {
        event: "refund.failed",
        payload: {
          refund: { entity: redacted.refund },
          payment: { entity: redacted.payment },
        },
      },
    });
    assert.equal(normalizedFailed.refundAttemptId, "refatt_valid_001");
  });

  await t.test("enforces 100 paise minimum order amount and maps 401 auth errors", async () => {    const provider = new RazorpayProvider({
      keyId: "rzp_test_key",
      keySecret: "rzp_test_sec",
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        json: async () => ({
          error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" },
        }),
      }),
    });

    await assert.rejects(
      () => provider.createPayment({ amountMinor: 99, currency: "INR", receipt: "r1" }),
      (err) => err.statusCode === 400 && err.message.includes("100 paise"),
    );

    await assert.rejects(
      () => provider.createPayment({ amountMinor: 100, currency: "INR", receipt: "r2" }),
      (err) => err.statusCode === 401 && err.code === "RAZORPAY_AUTH_FAILED",
    );

    const mappedNetwork = provider._mapGatewayError(
      new TypeError("Cannot read properties of undefined (reading 'status')"),
    );
    assert.equal(mappedNetwork.statusCode, 502);
    assert.equal(mappedNetwork.details?.code, "RAZORPAY_NETWORK_ERROR");
  });
});
