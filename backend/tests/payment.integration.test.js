/**
 * payment.integration.test.js
 *
 * Comprehensive integration test suite covering all 20 payment, webhook,
 * worker, reconciliation, refund, dispute, and tenant isolation requirements
 * using MongoMemoryServer and mocked Razorpay API responses (no live secrets).
 */

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import mongoose from "mongoose";
import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import app from "../server.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import Payment from "../models/Payment.js";
import WebhookEvent from "../models/WebhookEvent.js";
import { createSessionToken } from "../utils/auth.js";
import { RazorpayProvider } from "../services/payments/razorpay.provider.js";
import {
  paymentService,
  registerPaymentProvider,
  resetPaymentProviders,
} from "../services/payments/payment.service.js";
import {
  ingestWebhook,
  webhookWorker,
} from "../services/payments/payment-webhook-worker.service.js";
import paymentReconciliationService from "../services/payments/payment-reconciliation.service.js";
import registrationReviewService from "../services/registrations/registration-review.service.js";
import checkInService from "../services/registrations/check-in.service.js";
import { emailService } from "../services/email/email.service.js";
import { MockProvider } from "../services/email/providers/mock.provider.js";
import { notificationQueue } from "../services/email/notification-queue.service.js";
import {
  clearPaymentAlerts,
  getRecentPaymentAlerts,
} from "../services/payments/payment-logger.js";

const TEST_KEY_ID = "rzp_test_mock_key_id";
const TEST_KEY_SECRET = "rzp_test_mock_key_secret_123456";
const TEST_WEBHOOK_SECRET = "whsec_test_mock_secret_123456";

function signWebhook(rawBody, secret = TEST_WEBHOOK_SECRET) {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

function signCallback(orderId, paymentId, secret = TEST_KEY_SECRET) {
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function createMockGatewayState() {
  let seq = 1;
  const orders = new Map();
  const payments = new Map();
  const refunds = new Map();
  let forceNextFetchFail = false;

  const mockFetch = async (url, init = {}) => {
    const parsed = new URL(url);
    const path = parsed.pathname;
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : {};

    if (forceNextFetchFail) {
      forceNextFetchFail = false;
      return {
        ok: false,
        status: 503,
        json: async () => ({ error: { code: "SERVER_ERROR", description: "Temporary gateway outage" } }),
      };
    }

    if (method === "POST" && path.endsWith("/orders")) {
      const orderId = `order_mock_${seq++}`;
      const order = {
        id: orderId,
        entity: "order",
        amount: body.amount,
        amount_paid: 0,
        amount_due: body.amount,
        currency: body.currency || "INR",
        receipt: body.receipt,
        status: "created",
        notes: body.notes || {},
      };
      orders.set(orderId, order);
      return { ok: true, status: 200, json: async () => order };
    }

    const orderPaymentsMatch = path.match(/\/orders\/([^/]+)\/payments$/);
    if (method === "GET" && orderPaymentsMatch) {
      const orderId = decodeURIComponent(orderPaymentsMatch[1]);
      const items = [...payments.values()].filter((p) => p.order_id === orderId);
      return { ok: true, status: 200, json: async () => ({ entity: "collection", items }) };
    }

    const orderGetMatch = path.match(/\/orders\/([^/]+)$/);
    if (method === "GET" && orderGetMatch) {
      const orderId = decodeURIComponent(orderGetMatch[1]);
      const order = orders.get(orderId);
      if (!order) {
        return { ok: false, status: 404, json: async () => ({ error: { code: "BAD_REQUEST_ERROR", description: "Order not found" } }) };
      }
      return { ok: true, status: 200, json: async () => order };
    }

    const refundMatch = path.match(/\/payments\/([^/]+)\/refund$/);
    if (method === "POST" && refundMatch) {
      const paymentId = decodeURIComponent(refundMatch[1]);
      const payment = payments.get(paymentId);
      if (!payment) {
        return { ok: false, status: 404, json: async () => ({ error: { code: "BAD_REQUEST_ERROR", description: "Payment not found" } }) };
      }
      const refundId = `rfnd_mock_${seq++}`;
      const refundAmount = body.amount ?? payment.amount;
      payment.amount_refunded = (payment.amount_refunded || 0) + refundAmount;
      if (payment.amount_refunded >= payment.amount) {
        payment.status = "refunded";
      }
      const refund = {
        id: refundId,
        entity: "refund",
        amount: refundAmount,
        currency: payment.currency,
        payment_id: paymentId,
        status: "processed",
        notes: body.notes || {},
      };
      refunds.set(refundId, refund);
      return { ok: true, status: 200, json: async () => refund };
    }

    const paymentRefundsMatch = path.match(/\/payments\/([^/]+)\/refunds$/);
    if (method === "GET" && paymentRefundsMatch) {
      const paymentId = decodeURIComponent(paymentRefundsMatch[1]);
      const items = [...refunds.values()].filter((r) => r.payment_id === paymentId);
      return { ok: true, status: 200, json: async () => ({ entity: "collection", items }) };
    }

    const paymentGetMatch = path.match(/\/payments\/([^/]+)$/);
    if (method === "GET" && paymentGetMatch) {
      const paymentId = decodeURIComponent(paymentGetMatch[1]);
      const payment = payments.get(paymentId);
      if (!payment) {
        return { ok: false, status: 404, json: async () => ({ error: { code: "BAD_REQUEST_ERROR", description: "Payment not found" } }) };
      }
      return { ok: true, status: 200, json: async () => payment };
    }

    return { ok: false, status: 404, json: async () => ({ error: { description: "Unhandled mock endpoint" } }) };
  };

  return {
    orders,
    payments,
    refunds,
    mockFetch,
    setForceNextFetchFail: (val) => {
      forceNextFetchFail = val;
    },
    seedPayment(paymentObj) {
      payments.set(paymentObj.id, paymentObj);
      const order = orders.get(paymentObj.order_id);
      if (order && paymentObj.status === "captured") {
        order.status = "paid";
        order.amount_paid = paymentObj.amount;
        order.amount_due = 0;
      }
    },
  };
}

test("Razorpay Payment Gateway & Webhook Reconciliation Integration Suite", async (t) => {
  await setupTestDb();

  process.env.PAYMENT_PROVIDER = "razorpay";
  process.env.RAZORPAY_MODE = "test";
  process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
  process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const gateway = createMockGatewayState();
  const mockProvider = new RazorpayProvider({
    keyId: TEST_KEY_ID,
    keySecret: TEST_KEY_SECRET,
    webhookSecret: TEST_WEBHOOK_SECRET,
    fetchImpl: gateway.mockFetch,
  });
  registerPaymentProvider("razorpay", mockProvider);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  await Club.deleteMany({});
  await Event.deleteMany({});
  await Registration.deleteMany({});
  await Payment.deleteMany({});
  await WebhookEvent.deleteMany({});

  const clubA = await Club.create({
    name: "Club Alpha",
    slug: "club-alpha-pay",
    email: "alpha@paytest.local",
    passwordHash: "hash",
    status: "approved",
  });
  const clubB = await Club.create({
    name: "Club Beta",
    slug: "club-beta-pay",
    email: "beta@paytest.local",
    passwordHash: "hash",
    status: "approved",
  });

  const adminTokenA = createSessionToken({
    role: "club",
    clubId: clubA._id.toString(),
    clubSlug: clubA.slug,
  });
  const adminTokenB = createSessionToken({
    role: "club",
    clubId: clubB._id.toString(),
    clubSlug: clubB.slug,
  });

  let participantSequence = 0;
  const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
  const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

  const paidEvent = await Event.create({
    name: "Zephyr Paid Hackathon",
    slug: "zephyr-paid-hack",
    club: clubA._id,
    date: futureDate,
    venue: "Auditorium",
    fee: 150,
    capacity: 100,
    status: "open",
  });

  const expiredEvent = await Event.create({
    name: "Expired Event",
    slug: "expired-event",
    club: clubA._id,
    date: pastDate,
    venue: "Hall B",
    fee: 100,
    capacity: 50,
    status: "open",
  });

  const closedEvent = await Event.create({
    name: "Closed Event",
    slug: "closed-event",
    club: clubA._id,
    date: futureDate,
    venue: "Hall C",
    fee: 200,
    capacity: 50,
    status: "closed",
  });

  async function registerParticipant(email, eventSlug = paidEvent.slug, clubSlug = clubA.slug) {
    participantSequence += 1;
    const res = await fetch(`${baseUrl}/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: `Registrant ${crypto.randomUUID()}`,
        studentEmail: email,
        studentPhone: String(9876500000 + participantSequence),
        college: "Test Institute",
        amount: 1, // deliberately wrong client amount to ensure server ignores it
        eventSlug,
        clubSlug,
        paymentMethod: "razorpay",
      }),
    });
    const data = await res.json();
    assert.equal(res.status, 201, `Registration failed: ${JSON.stringify(data)}`);
    return data;
  }

  async function postWebhook(payloadObj, eventId, signatureOverride = null) {
    const rawBody = Buffer.from(JSON.stringify(payloadObj), "utf8");
    const sig = signatureOverride ?? signWebhook(rawBody);
    const res = await fetch(`${baseUrl}/webhooks/razorpay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": sig,
        "x-razorpay-event-id": eventId,
      },
      body: rawBody,
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  try {
    // 1 & 2. Valid Razorpay order creation & event fee used instead of client amount
    await t.test("1-2. Creates Razorpay order using server MongoDB event fee (ignoring client amount) and exposes no secrets", async () => {
      const reg = await registerParticipant("p1@example.com");
      const orderRes = await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-registration-token": reg.accessToken,
        },
        body: JSON.stringify({
          amount: 1,
          amountMinor: 100,
          currency: "USD",
          status: "captured",
        }),
      });
      const orderData = await orderRes.json();
      assert.equal(orderRes.status, 201);
      assert.equal(orderData.amountMinor, 15000);
      assert.equal(orderData.currency, "INR");
      assert.equal(orderData.keyId, TEST_KEY_ID);
      assert.ok(orderData.orderId.startsWith("order_mock_"));
      const serialized = JSON.stringify(orderData);
      assert.ok(!serialized.includes(TEST_KEY_SECRET));
      assert.ok(!serialized.includes(TEST_WEBHOOK_SECRET));

      // Reusing active order on repeat call returns 200 with same orderId
      const reuseRes = await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": reg.accessToken },
      });
      const reuseData = await reuseRes.json();
      assert.equal(reuseRes.status, 200);
      assert.equal(reuseData.reused, true);
      assert.equal(reuseData.orderId, orderData.orderId);
    });

    // 3. Invalid or expired event cannot create an order
    await t.test("3. Invalid, closed, or expired event cannot create an order", async () => {
      const regExpired = await Registration.create({
        studentName: "Expired User",
        studentEmail: "expired@example.com",
        event: expiredEvent._id,
        club: clubA._id,
        amount: 100,
        status: "pending",
        paymentState: "pending",
      });
      const resExpired = await fetch(`${baseUrl}/registrations/${regExpired._id}/payment/order`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminTokenA}` },
      });
      assert.equal(resExpired.status, 409);

      const regClosed = await Registration.create({
        studentName: "Closed User",
        studentEmail: "closed@example.com",
        event: closedEvent._id,
        club: clubA._id,
        amount: 200,
        status: "pending",
        paymentState: "pending",
      });
      const resClosed = await fetch(`${baseUrl}/registrations/${regClosed._id}/payment/order`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminTokenA}` },
      });
      assert.equal(resClosed.status, 422);
    });

    // 4, 5, 6. Browser callback signature acceptance/rejection using DB order ID, never marking paid alone
    await t.test("4-6. Browser callback verifies signature against DB order ID and keeps payment pending until webhook", async () => {
      const reg = await registerParticipant("cb1@example.com");
      const orderRes = await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": reg.accessToken },
      });
      const orderData = await orderRes.json();

      const payId = "pay_cb_valid_1";
      gateway.seedPayment({
        id: payId,
        order_id: orderData.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
        notes: {
          registrationId: reg.id,
          eventId: paidEvent._id.toString(),
          clubId: clubA._id.toString(),
        },
      });

      // Invalid signature rejected with 400
      const badCb = await fetch(`${baseUrl}/registrations/${reg.id}/payment/confirm-attempt`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-registration-token": reg.accessToken,
        },
        body: JSON.stringify({
          razorpay_order_id: orderData.orderId,
          razorpay_payment_id: payId,
          razorpay_signature: "0".repeat(64),
        }),
      });
      assert.equal(badCb.status, 400);

      // Valid callback signature accepted, yet registration remains pending webhook!
      const goodCb = await fetch(`${baseUrl}/registrations/${reg.id}/payment/confirm-attempt`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-registration-token": reg.accessToken,
        },
        body: JSON.stringify({
          razorpay_order_id: orderData.orderId,
          razorpay_payment_id: payId,
          razorpay_signature: signCallback(orderData.orderId, payId),
        }),
      });
      const goodCbBody = await goodCb.json();
      assert.equal(goodCb.status, 200);
      assert.equal(goodCbBody.verificationPending, true);
      assert.equal(goodCbBody.paymentState, "pending");

      const regInDb = await Registration.findById(reg.id);
      assert.equal(regInDb.paymentState, "pending");
      assert.equal(regInDb.status, "pending");
    });

    // 7 & 8. Invalid webhook signature rejected with 400; duplicate webhook event processed once
    await t.test("7-8. Invalid webhook signature rejected with 400 and duplicate webhook event is processed once", async () => {
      clearPaymentAlerts();
      const reg = await registerParticipant("dupwhk@example.com");
      const orderRes = await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": reg.accessToken },
      });
      const orderData = await orderRes.json();

      const payId = "pay_whk_dup_1";
      gateway.seedPayment({
        id: payId,
        order_id: orderData.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
        notes: {
          registrationId: reg.id,
          eventId: paidEvent._id.toString(),
          clubId: clubA._id.toString(),
        },
      });

      const payload = {
        event: "payment.captured",
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          payment: {
            entity: {
              id: payId,
              order_id: orderData.orderId,
              amount: 15000,
              currency: "INR",
              status: "captured",
              captured: true,
              notes: {
                registrationId: reg.id,
                eventId: paidEvent._id.toString(),
                clubId: clubA._id.toString(),
              },
            },
          },
        },
      };

      const badRes = await postWebhook(payload, "evt_bad_sig_1", "f".repeat(64));
      assert.equal(badRes.status, 400);
      assert.ok(getRecentPaymentAlerts().some((a) => a.alertType === "WEBHOOK_SIGNATURE_FAILURE"));

      const firstRes = await postWebhook(payload, "evt_dup_once_1");
      assert.equal(firstRes.status, 200);
      assert.equal(firstRes.body.duplicate, false);

      const secondRes = await postWebhook(payload, "evt_dup_once_1");
      assert.equal(secondRes.status, 200);
      assert.equal(secondRes.body.duplicate, true);

      await webhookWorker.drain();

      const updatedReg = await Registration.findById(reg.id);
      assert.equal(updatedReg.paymentState, "paid");
      assert.equal(updatedReg.status, "approved");
      assert.ok(updatedReg.regNo);
      assert.equal(await WebhookEvent.countDocuments({ providerEventId: "evt_dup_once_1" }), 1);

      const suspiciousReg = await registerParticipant("suspicious-capture@example.com");
      const suspiciousOrder = await (
        await fetch(`${baseUrl}/registrations/${suspiciousReg.id}/payment/order`, {
          method: "POST",
          headers: { "x-registration-token": suspiciousReg.accessToken },
        })
      ).json();
      const suspiciousDoc = await Registration.findById(suspiciousReg.id);
      suspiciousDoc.suspicionFlags.isSuspicious = true;
      await suspiciousDoc.save();

      const suspiciousPaymentId = "pay_suspicious_capture_1";
      gateway.seedPayment({
        id: suspiciousPaymentId,
        order_id: suspiciousOrder.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
        notes: {
          registrationId: suspiciousReg.id,
          eventId: paidEvent._id.toString(),
          clubId: clubA._id.toString(),
        },
      });
      await postWebhook(
        {
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: suspiciousPaymentId,
                order_id: suspiciousOrder.orderId,
                amount: 15000,
                currency: "INR",
                status: "captured",
                captured: true,
                notes: {
                  registrationId: suspiciousReg.id,
                  eventId: paidEvent._id.toString(),
                  clubId: clubA._id.toString(),
                },
              },
            },
          },
        },
        "evt_suspicious_capture_1",
      );
      await webhookWorker.drain();

      const suspiciousAfterCapture = await Registration.findById(suspiciousReg.id);
      assert.equal(suspiciousAfterCapture.paymentState, "paid");
      assert.equal(suspiciousAfterCapture.status, "pending");
    });

    // 9. Duplicate payment ID cannot be attached to another registration
    await t.test("9. Duplicate payment ID belonging to another registration flags reconciliation_required", async () => {
      const regA = await registerParticipant("ownerA@example.com");
      const orderA = await (await fetch(`${baseUrl}/registrations/${regA.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regA.accessToken },
      })).json();

      const sharedPayId = "pay_shared_collision_1";
      gateway.seedPayment({
        id: sharedPayId,
        order_id: orderA.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
        notes: {
          registrationId: regA.id,
          eventId: paidEvent._id.toString(),
          clubId: clubA._id.toString(),
        },
      });

      await postWebhook(
        {
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: sharedPayId,
                order_id: orderA.orderId,
                amount: 15000,
                currency: "INR",
                status: "captured",
                captured: true,
                notes: {
                  registrationId: regA.id,
                  eventId: paidEvent._id.toString(),
                  clubId: clubA._id.toString(),
                },
              },
            },
          },
        },
        "evt_owner_a_1",
      );
      await webhookWorker.drain();

      const regB = await registerParticipant("ownerB@example.com");
      const orderB = await (await fetch(`${baseUrl}/registrations/${regB.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regB.accessToken },
      })).json();

      await postWebhook(
        {
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: sharedPayId,
                order_id: orderB.orderId,
                amount: 15000,
                currency: "INR",
                status: "captured",
                captured: true,
                notes: {
                  registrationId: regB.id,
                  eventId: paidEvent._id.toString(),
                  clubId: clubA._id.toString(),
                },
              },
            },
          },
        },
        "evt_collision_b_1",
      );
      await webhookWorker.drain();

      const payB = await Payment.findOne({ registrationId: regB.id });
      const regBDoc = await Registration.findById(regB.id);
      assert.equal(payB.status, "reconciliation_required");
      assert.equal(payB.providerPaymentId, null);
      assert.equal(regBDoc.paymentState, "manual_review");
    });

    // 10 & 11. Amount mismatch and currency mismatch never mark payment captured
    await t.test("10-11. Amount mismatch and currency mismatch never mark payment captured", async () => {
      // Amount mismatch
      const regAmt = await registerParticipant("amt-mismatch@example.com");
      const ordAmt = await (await fetch(`${baseUrl}/registrations/${regAmt.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regAmt.accessToken },
      })).json();

      gateway.seedPayment({
        id: "pay_amt_mismatch_1",
        order_id: ordAmt.orderId,
        amount: 100, // tampered 1 INR instead of 150 INR
        currency: "INR",
        status: "captured",
        captured: true,
      });

      await postWebhook(
        {
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: "pay_amt_mismatch_1",
                order_id: ordAmt.orderId,
                amount: 100,
                currency: "INR",
                status: "captured",
                captured: true,
              },
            },
          },
        },
        "evt_amt_mismatch_1",
      );
      await webhookWorker.drain();

      const payAmt = await Payment.findOne({ registrationId: regAmt.id });
      const regAmtDoc = await Registration.findById(regAmt.id);
      assert.equal(payAmt.status, "reconciliation_required");
      assert.equal(regAmtDoc.paymentState, "manual_review");

      // Currency mismatch
      const regCur = await registerParticipant("cur-mismatch@example.com");
      const ordCur = await (await fetch(`${baseUrl}/registrations/${regCur.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regCur.accessToken },
      })).json();

      gateway.seedPayment({
        id: "pay_cur_mismatch_1",
        order_id: ordCur.orderId,
        amount: 15000,
        currency: "USD",
        status: "captured",
        captured: true,
      });

      await postWebhook(
        {
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: "pay_cur_mismatch_1",
                order_id: ordCur.orderId,
                amount: 15000,
                currency: "USD",
                status: "captured",
                captured: true,
              },
            },
          },
        },
        "evt_cur_mismatch_1",
      );
      await webhookWorker.drain();

      const payCur = await Payment.findOne({ registrationId: regCur.id });
      const regCurDoc = await Registration.findById(regCur.id);
      assert.equal(payCur.status, "reconciliation_required");
      assert.equal(regCurDoc.paymentState, "manual_review");
    });

    // 12, 13, 14. Authorized does not fulfill; captured marks paid once; out-of-order safe
    await t.test("12-14. Authorized does not fulfill; out-of-order captured before authorized reconciles safely without downgrade", async () => {
      const regAuth = await registerParticipant("auth-only@example.com");
      const ordAuth = await (await fetch(`${baseUrl}/registrations/${regAuth.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regAuth.accessToken },
      })).json();

      await postWebhook(
        {
          event: "payment.authorized",
          payload: {
            payment: {
              entity: {
                id: "pay_auth_only_1",
                order_id: ordAuth.orderId,
                amount: 15000,
                currency: "INR",
                status: "authorized",
              },
            },
          },
        },
        "evt_auth_only_1",
      );
      await webhookWorker.drain();

      const regAuthDoc = await Registration.findById(regAuth.id);
      const payAuthDoc = await Payment.findOne({ registrationId: regAuth.id });
      assert.equal(payAuthDoc.status, "authorized");
      assert.equal(regAuthDoc.paymentState, "pending");

      // Approving an online registration before capture is blocked
      await assert.rejects(
        () =>
          registrationReviewService.approveRegistration({
            id: regAuth.id,
            auth: { role: "club", clubId: clubA._id.toString() },
          }),
        (err) => err.details?.code === "PAYMENT_NOT_CAPTURED" || err.code === "PAYMENT_NOT_CAPTURED",
      );

      // Out-of-order: payment.captured arrives BEFORE payment.authorized
      const regOop = await registerParticipant("out-of-order@example.com");
      const ordOop = await (await fetch(`${baseUrl}/registrations/${regOop.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regOop.accessToken },
      })).json();

      gateway.seedPayment({
        id: "pay_oop_1",
        order_id: ordOop.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
        notes: {
          registrationId: regOop.id,
          eventId: paidEvent._id.toString(),
          clubId: clubA._id.toString(),
        },
      });

      await postWebhook(
        {
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: "pay_oop_1",
                order_id: ordOop.orderId,
                amount: 15000,
                currency: "INR",
                status: "captured",
                captured: true,
              },
            },
          },
        },
        "evt_oop_captured_1",
      );
      await webhookWorker.drain();

      // Late payment.authorized arrives AFTER capture — must NOT downgrade!
      await postWebhook(
        {
          event: "payment.authorized",
          payload: {
            payment: {
              entity: {
                id: "pay_oop_1",
                order_id: ordOop.orderId,
                amount: 15000,
                currency: "INR",
                status: "authorized",
              },
            },
          },
        },
        "evt_oop_late_auth_1",
      );
      await webhookWorker.drain();

      const payOop = await Payment.findOne({ registrationId: regOop.id });
      const regOopDoc = await Registration.findById(regOop.id);
      assert.equal(payOop.status, "captured");
      assert.equal(regOopDoc.paymentState, "paid");
      assert.equal(regOopDoc.status, "approved");
      assert.ok(regOopDoc.regNo);
    });

    // 15. Failed payment can be retried safely with a new attempt
    await t.test("15. Failed payment can be retried safely with new attempt without altering old attempt", async () => {
      const regRetry = await registerParticipant("retry@example.com");
      const ord1 = await (await fetch(`${baseUrl}/registrations/${regRetry.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regRetry.accessToken },
      })).json();

      await postWebhook(
        {
          event: "payment.failed",
          payload: {
            payment: {
              entity: {
                id: "pay_fail_1",
                order_id: ord1.orderId,
                amount: 15000,
                currency: "INR",
                status: "failed",
                error_code: "BAD_REQUEST_ERROR",
                error_description: "Insufficient funds",
              },
            },
          },
        },
        "evt_fail_retry_1",
      );
      await webhookWorker.drain();

      const oldAttempt = await Payment.findById(ord1.paymentId);
      assert.equal(oldAttempt.status, "failed");

      const ord2Res = await fetch(`${baseUrl}/registrations/${regRetry.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regRetry.accessToken },
      });
      const ord2 = await ord2Res.json();
      assert.equal(ord2Res.status, 201);
      assert.notEqual(ord2.paymentId, ord1.paymentId);
      assert.notEqual(ord2.orderId, ord1.orderId);

      const oldAttemptReloaded = await Payment.findById(ord1.paymentId);
      assert.equal(oldAttemptReloaded.status, "failed");
      assert.equal(oldAttemptReloaded.attemptNumber, 1);

      const newAttempt = await Payment.findById(ord2.paymentId);
      assert.equal(newAttempt.attemptNumber, 2);
      assert.equal(newAttempt.status, "checkout_started");
    });

    // 16. Refund and dispute events update state & block entry pass
    await t.test("16. Refund and dispute events update state, preserve history, and suspend entry pass", async () => {
      const regRef = await registerParticipant("refund@example.com");
      const ordRef = await (await fetch(`${baseUrl}/registrations/${regRef.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regRef.accessToken },
      })).json();

      const payId = "pay_to_refund_1";
      gateway.seedPayment({
        id: payId,
        order_id: ordRef.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
      });

      await postWebhook(
        {
          event: "order.paid",
          payload: {
            order: {
              entity: {
                id: ordRef.orderId,
                amount: 15000,
                amount_paid: 15000,
                currency: "INR",
                status: "paid",
              },
            },
            payment: {
              entity: {
                id: payId,
                order_id: ordRef.orderId,
                amount: 15000,
                currency: "INR",
                status: "captured",
                captured: true,
              },
            },
          },
        },
        "evt_order_paid_ref_1",
      );
      await webhookWorker.drain();

      // Issue full refund via admin API
      const refundRes = await fetch(`${baseUrl}/admin/payments/${ordRef.paymentId}/refund`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminTokenA}`,
        },
        body: JSON.stringify({ reason: "Participant requested valid cancellation refund" }),
      });
      const refundBody = await refundRes.json();
      assert.equal(refundRes.status, 200);
      assert.equal(refundBody.payment.status, "refunded");

      const regAfterRefund = await Registration.findById(regRef.id);
      assert.equal(regAfterRefund.paymentState, "refunded");
      assert.equal(
        regAfterRefund.status,
        "cancelled",
        "A full refund must cancel the registration so the seat is released",
      );
      assert.ok(regAfterRefund.history.some((h) => h.action === "payment_refunded"));

      // Entry pass and check-in must be blocked for refunded registrations
      await assert.rejects(
        () => checkInService.getEntryPassForRegistration(regRef.id),
        (err) =>
          err.statusCode === 400 &&
          (err.code === "PAYMENT_INVALID_FOR_PASS" ||
            /approved registrations/.test(err.message)),
      );

      // Dispute flow
      const regDisp = await registerParticipant("dispute@example.com");
      const ordDisp = await (await fetch(`${baseUrl}/registrations/${regDisp.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regDisp.accessToken },
      })).json();
      const payDispId = "pay_disp_1";
      gateway.seedPayment({
        id: payDispId,
        order_id: ordDisp.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
      });

      await postWebhook(
        {
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: payDispId,
                order_id: ordDisp.orderId,
                amount: 15000,
                currency: "INR",
                status: "captured",
                captured: true,
              },
            },
          },
        },
        "evt_disp_cap_1",
      );
      await webhookWorker.drain();

      await postWebhook(
        {
          event: "payment.dispute.created",
          payload: {
            dispute: {
              entity: {
                id: "disp_1",
                payment_id: payDispId,
                amount: 15000,
                currency: "INR",
                status: "open",
                reason_code: "fraudulent",
              },
            },
            payment: {
              entity: {
                id: payDispId,
                order_id: ordDisp.orderId,
                amount: 15000,
                currency: "INR",
              },
            },
          },
        },
        "evt_disp_created_1",
      );
      await webhookWorker.drain();

      const payDisp = await Payment.findById(ordDisp.paymentId);
      const regDispDoc = await Registration.findById(regDisp.id);
      assert.equal(payDisp.status, "disputed");
      assert.equal(payDisp.disputeId, "disp_1");
      assert.equal(regDispDoc.paymentState, "disputed");
    });

    // 17. Worker retry and dead-letter behavior
    await t.test("17. Worker retries transient errors with backoff and moves exhausted/permanent failures to dead_letter", async () => {
      clearPaymentAlerts();
      const reg = await registerParticipant("worker-dlq@example.com");
      const ord = await (await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": reg.accessToken },
      })).json();

      // Transient failure when fetching payment during capture
      gateway.setForceNextFetchFail(true);

      const evtRes = await ingestWebhook({
        providerName: "razorpay",
        rawBodyBuffer: Buffer.from(
          JSON.stringify({
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: "pay_worker_retry_1",
                  order_id: ord.orderId,
                  amount: 15000,
                  currency: "INR",
                  status: "captured",
                  captured: true,
                },
              },
            },
          }),
        ),
        headers: {
          "x-razorpay-signature": signWebhook(
            Buffer.from(
              JSON.stringify({
                event: "payment.captured",
                payload: {
                  payment: {
                    entity: {
                      id: "pay_worker_retry_1",
                      order_id: ord.orderId,
                      amount: 15000,
                      currency: "INR",
                      status: "captured",
                      captured: true,
                    },
                  },
                },
              }),
            ),
          ),
          "x-razorpay-event-id": "evt_worker_retry_1",
        },
        enqueueAsync: false,
      });
      assert.equal(evtRes.ok, true);

      // First processing attempt hits 503 -> marked failed with backoff
      const attempt1 = await webhookWorker.processNextEvent({ baseRetryDelayMs: 1 });
      assert.equal(attempt1.status, "failed");

      // Now seed the authoritative payment & fast-forward nextAttemptAt
      gateway.seedPayment({
        id: "pay_worker_retry_1",
        order_id: ord.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
      });
      await WebhookEvent.updateOne(
        { providerEventId: "evt_worker_retry_1" },
        { $set: { nextAttemptAt: new Date(Date.now() - 1000) } },
      );

      const attempt2 = await webhookWorker.processNextEvent({ baseRetryDelayMs: 1 });
      assert.equal(attempt2.status, "processed");

      // Exhausted retries -> dead_letter
      await WebhookEvent.create({
        provider: "razorpay",
        providerEventId: "evt_dlq_exhausted_1",
        eventType: "payment.captured",
        signatureVerified: false, // permanent verification failure
        payloadHash: "abc",
        status: "received",
        attempts: 0,
        maxAttempts: 3,
        nextAttemptAt: new Date(Date.now() - 1000),
      });

      const dlqOutcome = await webhookWorker.processNextEvent();
      assert.equal(dlqOutcome.status, "dead_letter");
      assert.ok(getRecentPaymentAlerts().some((a) => a.alertType === "WEBHOOK_DEAD_LETTER"));
    });

    // 18. Email is queued only after successful database commit
    await t.test("18. Email is queued only after successful database commit", async () => {
      notificationQueue.clear();
      const origSend = emailService.sendPaymentCaptured.bind(emailService);
      let sendCalledCount = 0;
      emailService.sendPaymentCaptured = async (...args) => {
        sendCalledCount++;
        return origSend(...args);
      };

      try {
        const reg = await registerParticipant("email-commit@example.com");
        const ord = await (await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
          method: "POST",
          headers: { "x-registration-token": reg.accessToken },
        })).json();

        // Force a mismatch so payment is NOT captured -> email must NOT be queued
        gateway.seedPayment({
          id: "pay_email_fail_1",
          order_id: ord.orderId,
          amount: 500, // wrong amount
          currency: "INR",
          status: "captured",
          captured: true,
        });

        await postWebhook(
          {
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: "pay_email_fail_1",
                  order_id: ord.orderId,
                  amount: 500,
                  currency: "INR",
                  status: "captured",
                  captured: true,
                },
              },
            },
          },
          "evt_email_abort_1",
        );
        await webhookWorker.drain();
        assert.equal(sendCalledCount, 0);

        // Now valid registration + capture -> email queued exactly once
        const regOk = await registerParticipant("email-ok@example.com");
        const ordOk = await (await fetch(`${baseUrl}/registrations/${regOk.id}/payment/order`, {
          method: "POST",
          headers: { "x-registration-token": regOk.accessToken },
        })).json();
        gateway.seedPayment({
          id: "pay_email_ok_1",
          order_id: ordOk.orderId,
          amount: 15000,
          currency: "INR",
          status: "captured",
          captured: true,
        });

        await postWebhook(
          {
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: "pay_email_ok_1",
                  order_id: ordOk.orderId,
                  amount: 15000,
                  currency: "INR",
                  status: "captured",
                  captured: true,
                },
              },
            },
          },
          "evt_email_ok_1",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();
        assert.equal(sendCalledCount, 1);
      } finally {
        emailService.sendPaymentCaptured = origSend;
      }
    });

    // 19. Manual reconciliation repairs a missed webhook
    await t.test("19. Manual reconciliation repairs a missed webhook and exposes safe admin queue fields", async () => {
      const regMissed = await registerParticipant("missed-whk@example.com");
      const ordMissed = await (await fetch(`${baseUrl}/registrations/${regMissed.id}/payment/order`, {
        method: "POST",
        headers: { "x-registration-token": regMissed.accessToken },
      })).json();

      // Provider captured the payment, but webhook was never delivered
      gateway.seedPayment({
        id: "pay_missed_whk_1",
        order_id: ordMissed.orderId,
        amount: 15000,
        currency: "INR",
        status: "captured",
        captured: true,
        notes: {
          registrationId: regMissed.id,
          eventId: paidEvent._id.toString(),
          clubId: clubA._id.toString(),
        },
      });

      const recRes = await fetch(`${baseUrl}/admin/payments/${ordMissed.paymentId}/reconcile`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminTokenA}`,
        },
        body: JSON.stringify({ reason: "Syncing missed webhook after user support ticket" }),
      });
      const recBody = await recRes.json();
      assert.equal(recRes.status, 200);
      assert.equal(recBody.outcome, "processed");

      const regDoc = await Registration.findById(regMissed.id);
      const payDoc = await Payment.findById(ordMissed.paymentId);
      assert.equal(payDoc.status, "captured");
      assert.equal(regDoc.paymentState, "paid");

      const queueRes = await fetch(`${baseUrl}/admin/payments/reconciliation-queue`, {
        headers: { Authorization: `Bearer ${adminTokenA}` },
      });
      const queueBody = await queueRes.json();
      assert.equal(queueRes.status, 200);
      assert.ok(queueBody.items.some((item) => item.id === ordMissed.paymentId));
      const row = queueBody.items.find((item) => item.id === ordMissed.paymentId);
      assert.equal(row.expectedAmountMinor, 15000);
      assert.equal(row.receivedAmountMinor, 15000);
      assert.equal(row.currency, "INR");
      assert.equal(row.providerOrderId, ordMissed.orderId);
      assert.equal(row.providerPaymentId, "pay_missed_whk_1");
    });

    // 20. Tenant isolation prevents one club from accessing another club's payments
    await t.test("20. Tenant isolation blocks Club B from reconciling, refunding, or viewing Club A payments", async () => {
      const paymentA = await Payment.findOne({ clubId: clubA._id });
      assert.ok(paymentA);

      const recCross = await fetch(`${baseUrl}/admin/payments/${paymentA._id}/reconcile`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminTokenB}`,
        },
        body: JSON.stringify({ reason: "Cross-tenant probe" }),
      });
      assert.equal(recCross.status, 403);

      const refCross = await fetch(`${baseUrl}/admin/payments/${paymentA._id}/refund`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminTokenB}`,
        },
        body: JSON.stringify({ reason: "Cross-tenant refund probe" }),
      });
      assert.equal(refCross.status, 403);

      const queueCross = await fetch(`${baseUrl}/admin/payments/reconciliation-queue`, {
        headers: { Authorization: `Bearer ${adminTokenB}` },
      });
      const queueCrossBody = await queueCross.json();
      assert.equal(queueCross.status, 200);
      assert.equal(queueCrossBody.items.length, 0);

      // Participant status endpoint blocks wrong registration token
      const statusCross = await fetch(`${baseUrl}/registrations/${paymentA.registrationId}/payment/status`, {
        headers: { "x-registration-token": "invalid-token" },
      });
      assert.equal(statusCross.status, 404);
    });

    // 21. Payment capture, refund, dispute emails & duplicate webhook suppression
    await t.test("21. Capture, refund, and dispute trigger emails once and suppress duplicate webhooks", async () => {
      const origProvider = emailService.getProvider();
      const mockMail = new MockProvider();
      emailService.setProvider(mockMail);
      notificationQueue.clear();

      try {
        // 21a. Capture + duplicate capture webhook (same & different providerEventId)
        const regCap = await registerParticipant("pay-email-cap@example.com");
        const ordCap = await (await fetch(`${baseUrl}/registrations/${regCap.id}/payment/order`, {
          method: "POST",
          headers: { "x-registration-token": regCap.accessToken },
        })).json();
        const payCapId = "pay_mail_cap_1";
        gateway.seedPayment({
          id: payCapId,
          order_id: ordCap.orderId,
          amount: 15000,
          currency: "INR",
          status: "captured",
          captured: true,
        });

        await postWebhook(
          {
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: payCapId,
                  order_id: ordCap.orderId,
                  amount: 15000,
                  currency: "INR",
                  status: "captured",
                  captured: true,
                },
              },
            },
          },
          "evt_mail_cap_1",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();

        // Duplicate capture with new eventId (and clear dedupCache to prove DB idempotency)
        notificationQueue.clear();
        await postWebhook(
          {
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: payCapId,
                  order_id: ordCap.orderId,
                  amount: 15000,
                  currency: "INR",
                  status: "captured",
                  captured: true,
                },
              },
            },
          },
          "evt_mail_cap_dup_2",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();

        const capMails = mockMail
          .findEmailsByRecipient("pay-email-cap@example.com")
          .filter((m) => m.subject.includes("Payment Confirmed"));
        assert.equal(capMails.length, 1);
        assert.ok(capMails[0].html.includes(payCapId));
        assert.equal(capMails[0].html.includes("#token="), false);

        // 21b. Refund email + duplicate refund webhook suppression
        const refundRes = await fetch(`${baseUrl}/admin/payments/${ordCap.paymentId}/refund`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminTokenA}`,
          },
          body: JSON.stringify({ reason: "Event slot cancelled by attendee" }),
        });
        assert.equal(refundRes.status, 200);
        const refundBody = await refundRes.json();
        await notificationQueue.drain();

        // Duplicate refund.processed webhook with same refundId after clearing in-memory queue
        notificationQueue.clear();
        await postWebhook(
          {
            event: "refund.processed",
            payload: {
              refund: {
                entity: {
                  id: refundBody.refundId,
                  payment_id: payCapId,
                  amount: 15000,
                  currency: "INR",
                  status: "processed",
                },
              },
              payment: {
                entity: {
                  id: payCapId,
                  order_id: ordCap.orderId,
                  amount: 15000,
                  amount_refunded: 15000,
                  currency: "INR",
                  status: "refunded",
                },
              },
            },
          },
          "evt_mail_ref_dup_1",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();

        const refMails = mockMail
          .findEmailsByRecipient("pay-email-cap@example.com")
          .filter((m) => m.subject.includes("Refund Notice"));
        assert.equal(refMails.length, 1);
        assert.ok(refMails[0].html.includes("Event slot cancelled by attendee"));

        // 21c. Dispute email + duplicate dispute webhook suppression
        const regDisp = await registerParticipant("pay-email-disp@example.com");
        const ordDisp = await (await fetch(`${baseUrl}/registrations/${regDisp.id}/payment/order`, {
          method: "POST",
          headers: { "x-registration-token": regDisp.accessToken },
        })).json();
        const payDispId = "pay_mail_disp_1";
        gateway.seedPayment({
          id: payDispId,
          order_id: ordDisp.orderId,
          amount: 15000,
          currency: "INR",
          status: "captured",
          captured: true,
        });
        await postWebhook(
          {
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: payDispId,
                  order_id: ordDisp.orderId,
                  amount: 15000,
                  currency: "INR",
                  status: "captured",
                  captured: true,
                },
              },
            },
          },
          "evt_mail_disp_cap_1",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();

        await postWebhook(
          {
            event: "payment.dispute.created",
            payload: {
              dispute: {
                entity: {
                  id: "disp_mail_1",
                  payment_id: payDispId,
                  amount: 15000,
                  currency: "INR",
                  status: "open",
                  reason_code: "product_not_received",
                },
              },
              payment: {
                entity: {
                  id: payDispId,
                  order_id: ordDisp.orderId,
                  amount: 15000,
                  currency: "INR",
                },
              },
            },
          },
          "evt_mail_disp_1",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();

        // Duplicate dispute webhook with different eventId
        notificationQueue.clear();
        await postWebhook(
          {
            event: "payment.dispute.created",
            payload: {
              dispute: {
                entity: {
                  id: "disp_mail_1",
                  payment_id: payDispId,
                  amount: 15000,
                  currency: "INR",
                  status: "open",
                  reason_code: "product_not_received",
                },
              },
              payment: {
                entity: {
                  id: payDispId,
                  order_id: ordDisp.orderId,
                  amount: 15000,
                  currency: "INR",
                },
              },
            },
          },
          "evt_mail_disp_dup_2",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();

        const dispMails = mockMail
          .findEmailsByRecipient("pay-email-disp@example.com")
          .filter((m) => m.subject.includes("Payment Dispute Notice"));
        assert.equal(dispMails.length, 1);
      } finally {
        emailService.setProvider(origProvider);
      }
    });

    // 22. Email provider failure isolation for payment capture and refund
    await t.test("22. Email provider failure never aborts or rolls back payment capture or refund", async () => {
      const origProvider = emailService.getProvider();
      const failingMail = new MockProvider();
      failingMail.setShouldFail(true, "SMTP Gateway Offline");
      emailService.setProvider(failingMail);
      notificationQueue.clear();

      try {
        const regIso = await registerParticipant("pay-email-iso@example.com");
        const ordIso = await (await fetch(`${baseUrl}/registrations/${regIso.id}/payment/order`, {
          method: "POST",
          headers: { "x-registration-token": regIso.accessToken },
        })).json();
        const payIsoId = "pay_mail_iso_1";
        gateway.seedPayment({
          id: payIsoId,
          order_id: ordIso.orderId,
          amount: 15000,
          currency: "INR",
          status: "captured",
          captured: true,
        });

        await postWebhook(
          {
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: payIsoId,
                  order_id: ordIso.orderId,
                  amount: 15000,
                  currency: "INR",
                  status: "captured",
                  captured: true,
                },
              },
            },
          },
          "evt_mail_iso_cap_1",
        );
        await webhookWorker.drain();
        await notificationQueue.drain();

        const payDoc = await Payment.findById(ordIso.paymentId);
        const regDoc = await Registration.findById(regIso.id);
        assert.equal(payDoc.status, "captured");
        assert.equal(regDoc.paymentState, "paid");

        const refundRes = await fetch(`${baseUrl}/admin/payments/${ordIso.paymentId}/refund`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminTokenA}`,
          },
          body: JSON.stringify({ reason: "Refund succeeds despite SMTP outage" }),
        });
        assert.equal(refundRes.status, 200);
        await notificationQueue.drain();

        const payAfterRefund = await Payment.findById(ordIso.paymentId);
        const regAfterRefund = await Registration.findById(regIso.id);
        assert.equal(payAfterRefund.status, "refunded");
        assert.equal(regAfterRefund.paymentState, "refunded");
      } finally {
        emailService.setProvider(origProvider);
      }
    });

    // 23. Wave 2 state-machine regressions
    await t.test("23. Wave 2 state-machine regressions", async () => {
      const createPaidRegistration = async (email, eventSlug = paidEvent.slug) => {
        const reg = await registerParticipant(email, eventSlug);
        const order = await (
          await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
            method: "POST",
            headers: { "x-registration-token": reg.accessToken },
          })
        ).json();
        return { reg, order };
      };

      const applyEvent = (normalizedEvent) =>
        paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: {
            provider: "razorpay",
            currency: "INR",
            occurredAt: new Date(),
            requiresAuthoritativeFetch: false,
            ...normalizedEvent,
          },
          source: "regression_test",
          performedBy: "regression_test",
        });

      // 22a. failed -> captured is surfaced instead of silently ignored
      {
        clearPaymentAlerts();
        const { reg, order } = await createPaidRegistration("wave2-failed-capture@example.com");
        await Payment.findByIdAndUpdate(order.paymentId, { status: "failed" });

        const outcome = await applyEvent({
          eventType: "payment.captured",
          targetStatus: "captured",
          providerOrderId: order.orderId,
          providerPaymentId: "pay_wave2_after_fail",
          amountMinor: 15000,
          notes: {
            registrationId: reg.id,
            eventId: paidEvent._id.toString(),
            clubId: clubA._id.toString(),
          },
        });

        assert.equal(outcome.outcome, "reconciliation_required");
        assert.equal((await Payment.findById(order.paymentId)).status, "reconciliation_required");
        assert.equal((await Registration.findById(reg.id)).paymentState, "manual_review");
        assert.ok(
          getRecentPaymentAlerts().some((a) => a.alertType === "CAPTURE_AFTER_ILLEGAL_STATE"),
        );
      }

      // 22b. disputed + captured reconciliation never clears an open dispute
      {
        const { reg, order } = await createPaidRegistration("wave2-disputed@example.com");
        await Payment.findByIdAndUpdate(order.paymentId, {
          status: "disputed",
          disputeId: "disp_open_wave2",
        });
        await Registration.findByIdAndUpdate(reg.id, { paymentState: "disputed" });

        const outcome = await applyEvent({
          eventType: "payment.captured",
          targetStatus: "captured",
          providerOrderId: order.orderId,
          providerPaymentId: "pay_wave2_disputed",
          amountMinor: 15000,
        });

        assert.equal(outcome.outcome, "already_disputed");
        assert.equal((await Payment.findById(order.paymentId)).status, "disputed");
        assert.equal((await Registration.findById(reg.id)).paymentState, "disputed");
      }

      // 22c. capture on a rejected registration is flagged, never marked paid
      {
        clearPaymentAlerts();
        const { reg, order } = await createPaidRegistration("wave2-rejected@example.com");
        await Registration.findByIdAndUpdate(reg.id, { status: "rejected" });

        const outcome = await applyEvent({
          eventType: "payment.captured",
          targetStatus: "captured",
          providerOrderId: order.orderId,
          providerPaymentId: "pay_wave2_rejected",
          amountMinor: 15000,
          notes: {
            registrationId: reg.id,
            eventId: paidEvent._id.toString(),
            clubId: clubA._id.toString(),
          },
        });

        assert.equal(outcome.outcome, "reconciliation_required");
        assert.equal((await Payment.findById(order.paymentId)).status, "reconciliation_required");
        const regDoc = await Registration.findById(reg.id);
        assert.equal(regDoc.paymentState, "manual_review");
        assert.notEqual(regDoc.paymentState, "paid");
        assert.ok(
          getRecentPaymentAlerts().some(
            (a) => a.alertType === "CAPTURE_ON_FINALIZED_REGISTRATION",
          ),
        );
      }

      // 22d. full refund of an approved paid registration cancels it, releases the
      // seat, promotes the waitlist, and blocks the entry pass
      {
        const refundEvent = await Event.create({
          name: "Wave 2 Refund Event",
          slug: "wave2-refund-event",
          club: clubA._id,
          date: futureDate,
          fee: 150,
          capacity: 1,
          status: "open",
        });
        const { reg, order } = await createPaidRegistration(
          "wave2-refund@example.com",
          refundEvent.slug,
        );
        const waitlisted = await Registration.create({
          studentName: "Waitlisted Refund Candidate",
          studentEmail: "wave2-waitlist@example.com",
          event: refundEvent._id,
          club: clubA._id,
          status: "waitlisted",
          waitlistedAt: new Date(),
          paymentState: "paid",
          amount: 150,
        });
        await Event.findByIdAndUpdate(refundEvent._id, { $inc: { waitlistedCount: 1 } });

        await Payment.findByIdAndUpdate(order.paymentId, {
          status: "captured",
          providerPaymentId: "pay_wave2_refund",
          amountReceivedMinor: 15000,
          capturedAt: new Date(),
        });
        await Registration.findByIdAndUpdate(reg.id, {
          status: "approved",
          paymentState: "paid",
          paymentId: order.paymentId,
          regNo: "REG-W2-REFUND",
        });
        await Event.findByIdAndUpdate(refundEvent._id, { $inc: { approvedCount: 1 } });

        const outcome = await applyEvent({
          eventType: "refund.created",
          targetStatus: "refunded",
          providerOrderId: order.orderId,
          providerPaymentId: "pay_wave2_refund",
          refundId: "rfnd_wave2_full_1",
          refundDeltaMinor: 15000,
          refundCumulativeMinor: 15000,
          amountMinor: 15000,
        });

        assert.equal(outcome.outcome, "processed");
        assert.equal(outcome.emailEffect.promotedRegistrations.length, 1);
        const regDoc = await Registration.findById(reg.id);
        assert.equal(regDoc.status, "cancelled");
        assert.equal(regDoc.paymentState, "refunded");
        assert.equal((await Payment.findById(order.paymentId)).status, "refunded");
        assert.equal((await Registration.findById(waitlisted._id)).status, "approved");
        const ev = await Event.findById(refundEvent._id).lean();
        assert.equal(ev.approvedCount, 1);
        assert.equal(ev.waitlistedCount, 0);
        await assert.rejects(
          () => checkInService.getEntryPassForRegistration(reg.id),
          (err) => err.statusCode === 400,
        );
      }

      // 22e. a stale attempt's failed webhook cannot overwrite the current attempt
      {
        const { reg, order: order1 } = await createPaidRegistration("wave2-stale@example.com");
        await Payment.findByIdAndUpdate(order1.paymentId, { status: "failed" });
        const order2 = await (
          await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
            method: "POST",
            headers: { "x-registration-token": reg.accessToken },
          })
        ).json();
        assert.notEqual(order2.paymentId, order1.paymentId);
        assert.equal(String((await Registration.findById(reg.id)).paymentId), String(order2.paymentId));

        const outcome = await applyEvent({
          eventType: "payment.failed",
          targetStatus: "failed",
          providerOrderId: order1.orderId,
          providerPaymentId: "pay_wave2_stale_failed",
          amountMinor: 15000,
          failureCode: "BAD_REQUEST_ERROR",
          failureMessageSafe: "stale failure",
        });

        assert.equal(outcome.outcome, "processed");
        const regAfter = await Registration.findById(reg.id);
        assert.equal(String(regAfter.paymentId), String(order2.paymentId));
        assert.equal(regAfter.paymentState, "pending");
      }

      // 22f. concurrent order creation yields exactly one attempt and one order
      {
        const reg = await registerParticipant("wave2-concurrent@example.com");
        const requestOrder = () =>
          fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
            method: "POST",
            headers: { "x-registration-token": reg.accessToken },
          }).then(async (res) => ({ status: res.status, body: await res.json() }));

        const [first, second] = await Promise.all([requestOrder(), requestOrder()]);
        assert.ok([200, 201].includes(first.status));
        assert.ok([200, 201].includes(second.status));
        assert.equal(first.body.orderId, second.body.orderId);
        assert.equal(await Payment.countDocuments({ registrationId: reg.id }), 1);
      }

      // 22g. a captured payment ID on the same order replaces a stale stored ID
      {
        const { reg, order } = await createPaidRegistration("wave2-multi-payid@example.com");
        await Payment.findByIdAndUpdate(order.paymentId, {
          status: "checkout_started",
          providerPaymentId: "pay_wave2_stale_id",
        });
        gateway.seedPayment({
          id: "pay_wave2_stale_id",
          order_id: order.orderId,
          amount: 15000,
          currency: "INR",
          status: "failed",
        });
        gateway.seedPayment({
          id: "pay_wave2_captured_id",
          order_id: order.orderId,
          amount: 15000,
          currency: "INR",
          status: "captured",
          captured: true,
          notes: {
            registrationId: reg.id,
            eventId: paidEvent._id.toString(),
            clubId: clubA._id.toString(),
          },
        });

        const outcome = await paymentReconciliationService.reconcilePayment({
          paymentId: order.paymentId,
          reason: "Regression: multiple payment IDs on one order",
        });

        assert.equal(outcome.outcome, "processed");
        const refreshed = await Payment.findById(order.paymentId);
        assert.equal(refreshed.providerPaymentId, "pay_wave2_captured_id");
        assert.equal(refreshed.status, "captured");
        assert.equal((await Registration.findById(reg.id)).paymentState, "paid");
      }

      // 22h. dispute-won resolves the dispute and restores the captured state
      {
        const { reg, order } = await createPaidRegistration("wave2-dispute-won@example.com");
        const payId = "pay_wave2_dispute_won";
        await Payment.findByIdAndUpdate(order.paymentId, {
          status: "disputed",
          disputeId: "disp_won_wave2",
          disputeReasonSafe: "fraudulent",
          providerPaymentId: payId,
        });
        await Registration.findByIdAndUpdate(reg.id, {
          paymentState: "disputed",
          paymentId: order.paymentId,
        });

        const [disputeWonEvent] = mockProvider.normalizeEvent({
          provider: "razorpay",
          providerEventId: "evt_wave2_dispute_won",
          eventType: "payment.dispute.won",
          payload: {
            event: "payment.dispute.won",
            payload: {
              dispute: {
                entity: {
                  id: "disp_won_wave2",
                  payment_id: payId,
                  amount: 15000,
                  currency: "INR",
                  status: "won",
                },
              },
              payment: {
                entity: {
                  id: payId,
                  order_id: order.orderId,
                  amount: 15000,
                  currency: "INR",
                  status: "captured",
                },
              },
            },
          },
        });
        assert.equal(disputeWonEvent.targetStatus, "captured");
        assert.equal(disputeWonEvent.disputeResolved, true);

        const outcome = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: disputeWonEvent,
          source: "regression_test",
          performedBy: "regression_test",
        });

        assert.equal(outcome.outcome, "processed");
        const refreshed = await Payment.findById(order.paymentId);
        assert.equal(refreshed.status, "captured");
        assert.equal(refreshed.disputeId, null);
        assert.equal((await Registration.findById(reg.id)).paymentState, "paid");
      }

      // 22i. dead-letter webhook replay is club-scoped and requeues the event
      {
        const deadLetter = await WebhookEvent.create({
          provider: "razorpay",
          providerEventId: "evt_wave2_dead_letter",
          eventType: "payment.captured",
          signatureVerified: true,
          payloadHash: "wave2-hash",
          payloadRedacted: {},
          status: "dead_letter",
          attempts: 3,
          maxAttempts: 3,
          clubId: clubA._id,
          nextAttemptAt: new Date(Date.now() - 1000),
        });

        const crossClubReplay = await fetch(
          `${baseUrl}/admin/payments/webhooks/${deadLetter._id}/replay`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${adminTokenB}` },
          },
        );
        assert.equal(crossClubReplay.status, 403);

        const replayRes = await fetch(
          `${baseUrl}/admin/payments/webhooks/${deadLetter._id}/replay`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${adminTokenA}` },
          },
        );
        assert.equal(replayRes.status, 200);
        assert.equal((await replayRes.json()).status, "received");

        await webhookWorker.drain();
        const replayedEvent = await WebhookEvent.findById(deadLetter._id);
        assert.equal(replayedEvent.status, "ignored");
        assert.equal(replayedEvent.attempts, 1);
      }
    });

    await t.test("24. Concurrent partial refunds, replay idempotency, provider failure release, and local persistence recovery", async () => {
      const seedCapturedPayment = async (email, payId, amountMinor = 15000) => {
        const reg = await registerParticipant(email);
        const order = await (
          await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
            method: "POST",
            headers: { "x-registration-token": reg.accessToken },
          })
        ).json();
        gateway.seedPayment({
          id: payId,
          order_id: order.orderId,
          amount: amountMinor,
          amount_refunded: 0,
          currency: "INR",
          status: "captured",
          captured: true,
          notes: {
            registrationId: reg.id,
            eventId: paidEvent._id.toString(),
            clubId: clubA._id.toString(),
          },
        });
        await Payment.findByIdAndUpdate(order.paymentId, {
          status: "captured",
          providerPaymentId: payId,
          amountMinor,
          amountReceivedMinor: amountMinor,
          capturedAt: new Date(),
        });
        await Registration.findByIdAndUpdate(reg.id, {
          status: "approved",
          paymentState: "paid",
          paymentId: order.paymentId,
        });
        return { reg, order };
      };

      const adminAuth = {
        role: "club",
        clubId: clubA._id.toString(),
        clubSlug: clubA.slug,
      };

      // 23a. Overlapping valid partial refunds accumulate accurately without stale cumulative totals
      {
        const { order } = await seedCapturedPayment("concurrent-partial-ok@example.com", "pay_conc_ok_1", 15000);
        const origRefund = mockProvider.refund.bind(mockProvider);
        const origApply = paymentService.applyProviderEventToPayment.bind(paymentService);
        let entered = 0;
        let releaseGate;
        const gate = new Promise((resolve) => {
          releaseGate = resolve;
        });
        const capturedEvents = [];

        mockProvider.refund = async (args) => {
          entered += 1;
          if (entered === 2) releaseGate();
          await gate;
          return origRefund(args);
        };
        paymentService.applyProviderEventToPayment = async (args) => {
          if (args.source === "admin_refund") {
            capturedEvents.push(args.normalizedEvent);
          }
          return origApply(args);
        };

        try {
          const [res1, res2] = await Promise.all([
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 6000,
              reason: "Partial refund 1",
              auth: adminAuth,
            }),
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 7000,
              reason: "Partial refund 2",
              auth: adminAuth,
            }),
          ]);

          assert.equal(res1.applied, true);
          assert.equal(res2.applied, true);
          assert.notEqual(res1.refundId, res2.refundId);
          assert.equal(
            new Set(capturedEvents.map((evt) => evt.refundId)).size,
            2,
            "Both concurrent refunds should invoke applyProviderEventToPayment (including any WriteConflict retry)",
          );
          for (const evt of capturedEvents) {
            assert.equal(
              evt.refundCumulativeMinor,
              null,
              "refundPayment must not pass a stale pre-call cumulative total",
            );
          }

          const finalPayment = await Payment.findById(order.paymentId).lean();
          assert.equal(finalPayment.status, "partially_refunded");
          assert.equal(finalPayment.refundAmountMinor, 13000);
          assert.equal(finalPayment.reservedRefundAmountMinor, 0);
          assert.equal(finalPayment.refundIds.length, 2);
          assert.ok(finalPayment.refundIds.includes(res1.refundId));
          assert.ok(finalPayment.refundIds.includes(res2.refundId));
          assert.equal(finalPayment.refundAttempts.length, 2);
          assert.ok(finalPayment.refundAttempts.every((a) => a.status === "applied"));
        } finally {
          mockProvider.refund = origRefund;
          paymentService.applyProviderEventToPayment = origApply;
        }
      }

      // 23b. Overlapping partial refunds exceeding remaining balance allow only one reservation
      {
        const { order } = await seedCapturedPayment("concurrent-over-refund@example.com", "pay_conc_over_1", 15000);
        const origRefund = mockProvider.refund.bind(mockProvider);
        let providerCallCount = 0;

        mockProvider.refund = async (args) => {
          providerCallCount += 1;
          await new Promise((resolve) => setTimeout(resolve, 40));
          return origRefund(args);
        };

        try {
          const settled = await Promise.allSettled([
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 10000,
              reason: "Overlapping refund A",
              auth: adminAuth,
            }),
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 10000,
              reason: "Overlapping refund B",
              auth: adminAuth,
            }),
          ]);

          const fulfilled = settled.filter((s) => s.status === "fulfilled");
          const rejected = settled.filter((s) => s.status === "rejected");
          assert.equal(fulfilled.length, 1, "Only one overlapping 10000 refund should succeed on 15000 payment");
          assert.equal(rejected.length, 1, "Second overlapping refund must be rejected");
          assert.equal(rejected[0].reason.statusCode, 409);
          assert.equal(providerCallCount, 1, "Provider refund must only be called for the winning reservation");

          const after = await Payment.findById(order.paymentId).lean();
          assert.equal(after.refundAmountMinor, 10000);
          assert.equal(after.reservedRefundAmountMinor, 0);
          assert.equal(after.status, "partially_refunded");
        } finally {
          mockProvider.refund = origRefund;
        }
      }

      // 23c. Definite provider rejection (4xx) releases reservation cleanly so retry succeeds
      {
        const { order } = await seedCapturedPayment("refund-provider-fail@example.com", "pay_ref_fail_1", 15000);
        const origRefund = mockProvider.refund.bind(mockProvider);
        mockProvider.refund = async () => {
          const { ProviderError } = await import("../utils/errors.js");
          throw new ProviderError("Simulated gateway 400 refund rejection", {
            statusCode: 400,
            providerCode: "BAD_REQUEST_ERROR",
          });
        };

        try {
          await assert.rejects(
            () =>
              paymentService.refundPayment({
                paymentId: order.paymentId,
                amountMinor: 8000,
                reason: "Initial failing refund",
                auth: adminAuth,
              }),
            /Simulated gateway 400 refund rejection/,
          );
        } finally {
          mockProvider.refund = origRefund;
        }

        const afterFail = await Payment.findById(order.paymentId).lean();
        assert.equal(afterFail.refundAmountMinor, 0);
        assert.equal(afterFail.reservedRefundAmountMinor, 0);
        assert.equal(afterFail.refundAttempts.length, 1);
        assert.equal(afterFail.refundAttempts[0].status, "failed");

        const retryRes = await paymentService.refundPayment({
          paymentId: order.paymentId,
          amountMinor: 8000,
          reason: "Retry refund after definite rejection",
          auth: adminAuth,
        });
        assert.equal(retryRes.applied, true);
        const afterRetry = await Payment.findById(order.paymentId).lean();
        assert.equal(afterRetry.refundAmountMinor, 8000);
        assert.equal(afterRetry.reservedRefundAmountMinor, 0);
      }

      // 23d. Repeated delivery of the same refund event is idempotent (delta-only & cumulative)
      {
        const { order } = await seedCapturedPayment("refund-replay-idempotent@example.com", "pay_ref_replay_1", 15000);
        const eventBase = {
          eventType: "refund.processed",
          provider: "razorpay",
          providerOrderId: order.orderId,
          providerPaymentId: "pay_ref_replay_1",
          refundId: "rfnd_replay_same_1",
          targetStatus: "partially_refunded",
          amountMinor: 15000,
          refundDeltaMinor: 5000,
          refundCumulativeMinor: null,
          currency: "INR",
        };

        const first = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: eventBase,
          source: "webhook",
          performedBy: "webhook",
        });
        assert.equal(first.outcome, "processed");

        const replayDelta = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: eventBase,
          source: "webhook",
          performedBy: "webhook",
        });
        assert.equal(replayDelta.outcome, "already_refunded");

        const afterSecondPartial = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: {
            ...eventBase,
            refundId: "rfnd_replay_second_2",
            refundDeltaMinor: 4000,
            refundCumulativeMinor: null,
          },
          source: "webhook",
          performedBy: "webhook",
        });
        assert.equal(afterSecondPartial.outcome, "processed");

        // Stale cumulative replay of the first refund must never lower totals
        const staleReplay = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: {
            ...eventBase,
            refundCumulativeMinor: 5000,
          },
          source: "webhook",
          performedBy: "webhook",
        });
        assert.equal(staleReplay.outcome, "already_refunded");

        const finalPay = await Payment.findById(order.paymentId).lean();
        assert.equal(finalPay.refundAmountMinor, 9000);
        assert.equal(finalPay.refundIds.length, 2);
      }

      // 23e. Provider success followed by local persistence failure keeps reservation for recovery
      {
        const { order } = await seedCapturedPayment("refund-persist-recovery@example.com", "pay_ref_recover_1", 15000);
        const origApply = paymentService.applyProviderEventToPayment.bind(paymentService);
        paymentService.applyProviderEventToPayment = async () => {
          throw new Error("Simulated local transaction write failure");
        };

        let thrownErr = null;
        try {
          await paymentService.refundPayment({
            paymentId: order.paymentId,
            amountMinor: 9000,
            reason: "Refund hitting local write failure",
            auth: adminAuth,
          });
        } catch (err) {
          thrownErr = err;
        } finally {
          paymentService.applyProviderEventToPayment = origApply;
        }

        assert.ok(thrownErr, "Expected persistence failure to be surfaced");
        assert.equal(thrownErr.statusCode, 500);
        assert.equal(thrownErr.code, "REFUND_PERSISTENCE_FAILED");
        assert.ok(thrownErr.details?.providerRefundId);
        assert.ok(thrownErr.details?.attemptId);

        const heldPayment = await Payment.findById(order.paymentId).lean();
        assert.equal(heldPayment.refundAmountMinor, 0);
        assert.equal(heldPayment.reservedRefundAmountMinor, 9000);
        assert.equal(heldPayment.refundAttempts.length, 1);
        assert.equal(heldPayment.refundAttempts[0].status, "reconciliation_required");
        assert.equal(
          heldPayment.refundAttempts[0].providerRefundId,
          thrownErr.details.providerRefundId,
        );

        // Overlapping refund cannot spend the held balance before recovery
        await assert.rejects(
          () =>
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 9000,
              reason: "Should be blocked by held reservation",
              auth: adminAuth,
            }),
          (err) => err.statusCode === 409,
        );

        // Webhook delivery for the accepted provider refund recovers and settles the attempt
        const recovered = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: {
            eventType: "refund.processed",
            provider: "razorpay",
            providerOrderId: order.orderId,
            providerPaymentId: "pay_ref_recover_1",
            refundId: thrownErr.details.providerRefundId,
            targetStatus: "partially_refunded",
            amountMinor: 15000,
            refundDeltaMinor: 9000,
            refundCumulativeMinor: 9000,
            currency: "INR",
          },
          source: "webhook",
          performedBy: "webhook",
        });
        assert.equal(recovered.outcome, "processed");

        const settled = await Payment.findById(order.paymentId).lean();
        assert.equal(settled.status, "partially_refunded");
        assert.equal(settled.refundAmountMinor, 9000);
        assert.equal(settled.reservedRefundAmountMinor, 0);
        assert.equal(settled.refundAttempts[0].status, "applied");
        assert.ok(settled.refundIds.includes(thrownErr.details.providerRefundId));

        // Replaying the same refund event again does not double-count or go negative
        const replayAfterRecovery = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: {
            eventType: "refund.processed",
            provider: "razorpay",
            providerOrderId: order.orderId,
            providerPaymentId: "pay_ref_recover_1",
            refundId: thrownErr.details.providerRefundId,
            targetStatus: "partially_refunded",
            amountMinor: 15000,
            refundDeltaMinor: 9000,
            refundCumulativeMinor: null,
            currency: "INR",
          },
          source: "webhook",
          performedBy: "webhook",
        });
        assert.equal(replayAfterRecovery.outcome, "already_refunded");
        const finalSettled = await Payment.findById(order.paymentId).lean();
        assert.equal(finalSettled.refundAmountMinor, 9000);
        assert.equal(finalSettled.reservedRefundAmountMinor, 0);
      }

      // 23f. Timeout after possible provider acceptance holds reservation and settles via reconciliation
      {
        const { order } = await seedCapturedPayment("refund-timeout-accepted@example.com", "pay_ref_timeout_1", 15000);
        const origRefund = mockProvider.refund.bind(mockProvider);
        let acceptedRefundId = null;

        mockProvider.refund = async (args) => {
          // Simulate gateway accepting the refund before the response times out
          const accepted = await origRefund(args);
          acceptedRefundId = accepted.refundId;
          const { ProviderError } = await import("../utils/errors.js");
          throw new ProviderError("Unable to reach payment gateway: request timed out", {
            code: "RAZORPAY_NETWORK_ERROR",
          });
        };

        let timeoutErr = null;
        try {
          await paymentService.refundPayment({
            paymentId: order.paymentId,
            amountMinor: 15000,
            reason: "Full refund hitting gateway timeout",
            auth: adminAuth,
          });
        } catch (err) {
          timeoutErr = err;
        } finally {
          mockProvider.refund = origRefund;
        }

        assert.ok(timeoutErr, "Expected timeout error to be surfaced");
        assert.equal(timeoutErr.code, "REFUND_OUTCOME_UNCERTAIN");
        assert.equal(timeoutErr.details?.reconciliationRequired, true);
        assert.equal(timeoutErr.details?.reservedBalanceHeld, true);
        assert.ok(acceptedRefundId, "Provider should have accepted refund before timeout");

        const held = await Payment.findById(order.paymentId).lean();
        assert.equal(held.status, "captured");
        assert.equal(held.refundAmountMinor, 0);
        assert.equal(held.reservedRefundAmountMinor, 15000);
        assert.equal(held.refundAttempts.length, 1);
        assert.equal(held.refundAttempts[0].status, "reconciliation_required");
        assert.equal(held.refundAttempts[0].providerRefundId, null);

        // Retry with explicit amount AND null (full balance) are both blocked with 409
        await assert.rejects(
          () =>
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 5000,
              reason: "Should be blocked while prior refund is uncertain",
              auth: adminAuth,
            }),
          (err) => err.statusCode === 409 && err.details?.code === "REFUND_INSUFFICIENT_BALANCE",
        );
        await assert.rejects(
          () =>
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: null,
              reason: "Full retry should be blocked while prior refund is uncertain",
              auth: adminAuth,
            }),
          (err) => err.statusCode === 409 && err.details?.code === "REFUND_INSUFFICIENT_BALANCE",
        );

        // Scheduled reconciliation picks up the payment even though payment.status is still "captured"
        const summary = await paymentReconciliationService.reconcilePendingPayments({
          clubId: clubA._id,
          limit: 50,
        });
        assert.ok(summary.checked >= 1, "Scheduled reconciliation should pick up uncertain refund attempt");

        const reconciled = await Payment.findById(order.paymentId).lean();
        assert.equal(reconciled.status, "refunded");
        assert.equal(reconciled.refundAmountMinor, 15000);
        assert.equal(reconciled.reservedRefundAmountMinor, 0);
        assert.ok(reconciled.refundIds.includes(acceptedRefundId));
        assert.equal(reconciled.refundAttempts[0].status, "applied");
        assert.equal(reconciled.refundAttempts[0].providerRefundId, acceptedRefundId);

        // Repeated webhook delivery after reconciliation is strictly idempotent
        const webhookReplay = await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: {
            eventType: "refund.processed",
            provider: "razorpay",
            providerOrderId: order.orderId,
            providerPaymentId: "pay_ref_timeout_1",
            refundId: acceptedRefundId,
            targetStatus: "refunded",
            amountMinor: 15000,
            refundDeltaMinor: 15000,
            refundCumulativeMinor: 15000,
            currency: "INR",
          },
          source: "webhook",
          performedBy: "webhook",
        });
        assert.equal(webhookReplay.outcome, "already_refunded");
        const afterReplay = await Payment.findById(order.paymentId).lean();
        assert.equal(afterReplay.refundAmountMinor, 15000);
        assert.equal(afterReplay.reservedRefundAmountMinor, 0);
      }

      // 23g. Ambiguous 5xx response keeps reservation held; refund.failed webhook releases it idempotently
      {
        const { order } = await seedCapturedPayment("refund-503-uncertain@example.com", "pay_ref_503_1", 15000);
        const origRefund = mockProvider.refund.bind(mockProvider);
        mockProvider.refund = async () => {
          const { ProviderError } = await import("../utils/errors.js");
          throw new ProviderError("Razorpay API rejected request (SERVER_ERROR): Gateway overloaded", {
            statusCode: 503,
            providerCode: "SERVER_ERROR",
          });
        };

        let err503 = null;
        try {
          await paymentService.refundPayment({
            paymentId: order.paymentId,
            amountMinor: 6000,
            reason: "Refund hitting 503",
            auth: adminAuth,
          });
        } catch (err) {
          err503 = err;
        } finally {
          mockProvider.refund = origRefund;
        }

        assert.equal(err503?.code, "REFUND_OUTCOME_UNCERTAIN");
        assert.equal(err503?.details?.providerStatusCode, 503);
        const attemptId = err503.details.attemptId;

        const held503 = await Payment.findById(order.paymentId).lean();
        assert.equal(held503.reservedRefundAmountMinor, 6000);
        assert.equal(held503.refundAttempts[0].status, "reconciliation_required");

        // Trying to refund 10000 exceeds remaining 9000 while 6000 is uncertain
        await assert.rejects(
          () =>
            paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 10000,
              reason: "Cannot spend uncertain balance",
              auth: adminAuth,
            }),
          (err) => err.statusCode === 409 && err.details?.code === "REFUND_INSUFFICIENT_BALANCE",
        );

        // refund.failed webhook releases the reservation cleanly and replay is idempotent
        const failEvent = {
          eventType: "refund.failed",
          provider: "razorpay",
          providerOrderId: order.orderId,
          providerPaymentId: "pay_ref_503_1",
          refundId: "rfnd_503_failed_1",
          targetStatus: "refund_failed_audit",
          amountMinor: 6000,
          currency: "INR",
          notes: { attemptId },
          failureMessageSafe: "Refund failed at gateway",
        };
        await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: failEvent,
          source: "webhook",
          performedBy: "webhook",
        });
        await paymentService.applyProviderEventToPayment({
          provider: mockProvider,
          normalizedEvent: failEvent,
          source: "webhook",
          performedBy: "webhook",
        });

        const released = await Payment.findById(order.paymentId).lean();
        assert.equal(released.reservedRefundAmountMinor, 0);
        assert.equal(released.refundAttempts[0].status, "failed");
        assert.equal(released.refundAttempts[0].providerRefundId, "rfnd_503_failed_1");
      }

      // 23h. Authoritative fetchPayment fallback settles uncertain attempt without fetchPaymentRefunds
      {
        const { order } = await seedCapturedPayment("refund-fetch-fallback@example.com", "pay_ref_fallback_1", 15000);
        const origRefund = mockProvider.refund.bind(mockProvider);
        const origFetchRefunds = mockProvider.fetchPaymentRefunds;
        mockProvider.refund = async (args) => {
          await origRefund(args);
          const { ProviderError } = await import("../utils/errors.js");
          throw new ProviderError("Connection reset by peer", {
            code: "RAZORPAY_NETWORK_ERROR",
          });
        };

        try {
          await assert.rejects(
            () =>
              paymentService.refundPayment({
                paymentId: order.paymentId,
                amountMinor: 7500,
                reason: "Refund hitting connection reset",
                auth: adminAuth,
              }),
            (err) => err.code === "REFUND_OUTCOME_UNCERTAIN",
          );
        } finally {
          mockProvider.refund = origRefund;
        }

        // Disable fetchPaymentRefunds to verify payment-snapshot-only reconciliation
        mockProvider.fetchPaymentRefunds = undefined;
        try {
          const recResult = await paymentReconciliationService.reconcilePayment({
            paymentId: order.paymentId,
            reason: "Reconcile uncertain refund via fetchPayment snapshot",
            auth: adminAuth,
          });
          assert.equal(recResult.outcome, "processed");
        } finally {
          mockProvider.fetchPaymentRefunds = origFetchRefunds;
        }

        const settledFallback = await Payment.findById(order.paymentId).lean();
        assert.equal(settledFallback.status, "partially_refunded");
        assert.equal(settledFallback.refundAmountMinor, 7500);
        assert.equal(settledFallback.reservedRefundAmountMinor, 0);
        assert.equal(settledFallback.refundAttempts[0].status, "applied");
      }

      // 23i. Gateway accepts refund, local persistence of providerRefundId fails,
      // and a later webhook settles the matching reservation via attemptId without double-counting
      {
        const { order } = await seedCapturedPayment("refund-attempt-corr-whk@example.com", "pay_ref_corr_whk_1", 15000);
        const origUpdateOne = Payment.updateOne.bind(Payment);
        let interceptedAcceptUpdate = false;

        Payment.updateOne = async (filter, update, options) => {
          if (
            filter &&
            String(filter._id || "") === String(order.paymentId) &&
            update?.$set?.["refundAttempts.$.status"] === "provider_accepted"
          ) {
            interceptedAcceptUpdate = true;
            throw new Error("Simulated failure persisting providerRefundId");
          }
          return origUpdateOne(filter, update, options);
        };

        let persistErr = null;
        try {
          await paymentService.refundPayment({
            paymentId: order.paymentId,
            amountMinor: 5000,
            reason: "Partial refund losing providerRefundId persistence",
            auth: adminAuth,
          });
        } catch (err) {
          persistErr = err;
        } finally {
          Payment.updateOne = origUpdateOne;
        }

        assert.equal(interceptedAcceptUpdate, true);
        assert.equal(persistErr?.code, "REFUND_PERSISTENCE_FAILED");
        const lostAttemptId = persistErr.details?.attemptId;
        const acceptedRefundId = persistErr.details?.providerRefundId;
        assert.ok(lostAttemptId);
        assert.ok(acceptedRefundId);

        // Verify the gateway received the exact attemptId in refund notes
        const gatewayRefund = gateway.refunds.get(acceptedRefundId);
        assert.equal(gatewayRefund?.notes?.attemptId, lostAttemptId);

        // Add a second concurrent reservation of the SAME amount (5000) to prove
        // correlation settles only the matching attempt, not by amount guessing.
        await Payment.updateOne(
          { _id: order.paymentId },
          {
            $inc: { reservedRefundAmountMinor: 5000 },
            $push: {
              refundAttempts: {
                attemptId: "refatt_other_same_amount",
                amountMinor: 5000,
                status: "reserved",
                providerRefundId: null,
                reason: "Unrelated reservation of identical amount",
                performedBy: "ADMIN",
              },
            },
          },
        );

        const heldBeforeWebhook = await Payment.findById(order.paymentId).lean();
        assert.equal(heldBeforeWebhook.refundAmountMinor, 0);
        assert.equal(heldBeforeWebhook.reservedRefundAmountMinor, 10000);
        const lostAttemptBefore = heldBeforeWebhook.refundAttempts.find(
          (a) => a.attemptId === lostAttemptId,
        );
        assert.equal(lostAttemptBefore?.status, "reserved");
        assert.equal(lostAttemptBefore?.providerRefundId, null);

        // Deliver real signed webhook carrying refund.notes.attemptId
        const webhookPayload = {
          event: "refund.processed",
          created_at: Math.floor(Date.now() / 1000),
          payload: {
            refund: {
              entity: {
                id: acceptedRefundId,
                payment_id: "pay_ref_corr_whk_1",
                amount: 5000,
                currency: "INR",
                status: "processed",
                notes: {
                  reason: "Partial refund losing providerRefundId persistence",
                  attemptId: lostAttemptId,
                },
              },
            },
            payment: {
              entity: {
                id: "pay_ref_corr_whk_1",
                order_id: order.orderId,
                amount: 15000,
                amount_refunded: 5000,
                currency: "INR",
                status: "captured",
              },
            },
          },
        };

        await postWebhook(webhookPayload, "evt_ref_corr_whk_1");
        await webhookWorker.drain();

        const storedWebhook = await WebhookEvent.findOne({
          providerEventId: "evt_ref_corr_whk_1",
        }).lean();
        assert.equal(storedWebhook?.status, "processed");
        assert.equal(
          storedWebhook?.payloadRedacted?.refund?.notes?.attemptId,
          lostAttemptId,
        );

        const settledAfterWebhook = await Payment.findById(order.paymentId).lean();
        assert.equal(settledAfterWebhook.status, "partially_refunded");
        assert.equal(settledAfterWebhook.refundAmountMinor, 5000);
        assert.equal(settledAfterWebhook.reservedRefundAmountMinor, 5000);
        assert.deepEqual(settledAfterWebhook.refundIds, [acceptedRefundId]);
        const settledLost = settledAfterWebhook.refundAttempts.find(
          (a) => a.attemptId === lostAttemptId,
        );
        const untouchedOther = settledAfterWebhook.refundAttempts.find(
          (a) => a.attemptId === "refatt_other_same_amount",
        );
        assert.equal(settledLost?.status, "applied");
        assert.equal(settledLost?.providerRefundId, acceptedRefundId);
        assert.equal(untouchedOther?.status, "reserved");
        assert.equal(untouchedOther?.providerRefundId, null);

        // Second distinct webhook event for the same refund must NOT double-count
        // or release the unrelated reservation.
        await postWebhook(webhookPayload, "evt_ref_corr_whk_2");
        await webhookWorker.drain();

        const afterSecondWebhook = await Payment.findById(order.paymentId).lean();
        assert.equal(afterSecondWebhook.refundAmountMinor, 5000);
        assert.equal(afterSecondWebhook.reservedRefundAmountMinor, 5000);
        assert.deepEqual(afterSecondWebhook.refundIds, [acceptedRefundId]);
        assert.equal(
          afterSecondWebhook.refundAttempts.find((a) => a.attemptId === "refatt_other_same_amount")?.status,
          "reserved",
        );
      }

      // 23j. Existing provider-side refunds missing from MongoDB are reconciled before
      // reserving so subsequent refunds produce exact totals, cancel registration, and release capacity
      {
        const createCapacityEvent = (slug) =>
          Event.create({
            name: `Unsynced Refund Event ${slug}`,
            slug,
            club: clubA._id,
            date: futureDate,
            fee: 150,
            capacity: 5,
            approvedCount: 0,
            status: "open",
          });

        const seedApprovedForEvent = async (ev, email, payId, amountMinor = 15000) => {
          const reg = await registerParticipant(email, ev.slug);
          const order = await (
            await fetch(`${baseUrl}/registrations/${reg.id}/payment/order`, {
              method: "POST",
              headers: { "x-registration-token": reg.accessToken },
            })
          ).json();
          gateway.seedPayment({
            id: payId,
            order_id: order.orderId,
            amount: amountMinor,
            amount_refunded: 0,
            currency: "INR",
            status: "captured",
            captured: true,
            notes: {
              registrationId: reg.id,
              eventId: ev._id.toString(),
              clubId: clubA._id.toString(),
            },
          });
          await Payment.findByIdAndUpdate(order.paymentId, {
            status: "captured",
            providerPaymentId: payId,
            amountMinor,
            amountReceivedMinor: amountMinor,
            capturedAt: new Date(),
          });
          await Registration.findByIdAndUpdate(reg.id, {
            status: "approved",
            paymentState: "paid",
            paymentId: order.paymentId,
            regNo: `REG-${payId}`,
          });
          await Event.findByIdAndUpdate(ev._id, { $inc: { approvedCount: 1 } });
          return { reg, order };
        };

        // Case 1: Provider already refunded 6000 (rfnd_ext_unsynced_1), local DB has 0.
        {
          const ev = await createCapacityEvent("unsynced-partial-then-full");
          const { reg, order } = await seedApprovedForEvent(
            ev,
            "unsynced-partial-1@example.com",
            "pay_unsynced_1",
            15000,
          );
          const gwPayment = gateway.payments.get("pay_unsynced_1");
          gwPayment.amount_refunded = 6000;
          gateway.refunds.set("rfnd_ext_unsynced_1", {
            id: "rfnd_ext_unsynced_1",
            entity: "refund",
            amount: 6000,
            currency: "INR",
            payment_id: "pay_unsynced_1",
            status: "processed",
            notes: {},
          });

          const origRefund = mockProvider.refund.bind(mockProvider);
          let refundCalls = 0;
          mockProvider.refund = async (args) => {
            refundCalls += 1;
            return origRefund(args);
          };

          try {
            // Requesting 10000 reconciles the 6000 provider refund locally and rejects with 409
            await assert.rejects(
              () =>
                paymentService.refundPayment({
                  paymentId: order.paymentId,
                  amountMinor: 10000,
                  reason: "Should fail after syncing provider partial refund",
                  auth: adminAuth,
                }),
              (err) =>
                err.statusCode === 409 &&
                err.details?.code === "REFUND_INSUFFICIENT_BALANCE" &&
                err.details?.remainingRefundableMinor === 9000,
            );
            assert.equal(refundCalls, 0);

            const afterReject = await Payment.findById(order.paymentId).lean();
            assert.equal(afterReject.status, "partially_refunded");
            assert.equal(afterReject.refundAmountMinor, 6000);
            assert.equal(afterReject.reservedRefundAmountMinor, 0);
            assert.deepEqual(afterReject.refundIds, ["rfnd_ext_unsynced_1"]);

            // Refunding the remaining 9000 completes a full 15000 refund, cancels registration, releases capacity
            const finalRef = await paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 9000,
              reason: "Refund remaining balance",
              auth: adminAuth,
            });
            assert.equal(refundCalls, 1);
            assert.equal(finalRef.applied, true);
            assert.equal(finalRef.payment.status, "refunded");
            assert.equal(finalRef.payment.refundAmountMinor, 15000);
            assert.match(finalRef.message, /Full refund/);

            const settledPay = await Payment.findById(order.paymentId).lean();
            assert.equal(settledPay.status, "refunded");
            assert.equal(settledPay.refundAmountMinor, 15000);
            assert.equal(settledPay.reservedRefundAmountMinor, 0);
            assert.ok(settledPay.refundIds.includes("rfnd_ext_unsynced_1"));
            assert.ok(settledPay.refundIds.includes(finalRef.refundId));

            const settledReg = await Registration.findById(reg.id).lean();
            assert.equal(settledReg.status, "cancelled");
            assert.equal(settledReg.paymentState, "refunded");

            const settledEv = await Event.findById(ev._id).lean();
            assert.equal(settledEv.approvedCount, 0);

            // Replaying the external refund webhook is strictly idempotent
            const replay = await paymentService.applyProviderEventToPayment({
              provider: mockProvider,
              normalizedEvent: {
                eventType: "refund.processed",
                provider: "razorpay",
                providerOrderId: order.orderId,
                providerPaymentId: "pay_unsynced_1",
                refundId: "rfnd_ext_unsynced_1",
                targetStatus: "partially_refunded",
                amountMinor: 15000,
                refundDeltaMinor: 6000,
                refundCumulativeMinor: 6000,
                currency: "INR",
              },
              source: "webhook",
              performedBy: "webhook",
            });
            assert.equal(replay.outcome, "already_refunded");
            assert.equal((await Payment.findById(order.paymentId).lean()).refundAmountMinor, 15000);
          } finally {
            mockProvider.refund = origRefund;
          }
        }

        // Case 2: Unsynced partial refund with fetchPaymentRefunds unavailable + null amountMinor
        {
          const ev = await createCapacityEvent("unsynced-snapshot-only");
          const { reg, order } = await seedApprovedForEvent(
            ev,
            "unsynced-partial-2@example.com",
            "pay_unsynced_2",
            15000,
          );
          const gwPayment = gateway.payments.get("pay_unsynced_2");
          gwPayment.amount_refunded = 6000;

          const origFetchRefunds = mockProvider.fetchPaymentRefunds;
          const origRefund = mockProvider.refund.bind(mockProvider);
          let sentRefundAmount = null;
          mockProvider.fetchPaymentRefunds = undefined;
          mockProvider.refund = async (args) => {
            sentRefundAmount = args.amountMinor;
            return origRefund(args);
          };

          try {
            const res = await paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: null,
              reason: "Refund remaining via snapshot reconciliation",
              auth: adminAuth,
            });
            assert.equal(sentRefundAmount, 9000);
            assert.equal(res.payment.status, "refunded");
            assert.equal(res.payment.refundAmountMinor, 15000);
          } finally {
            mockProvider.fetchPaymentRefunds = origFetchRefunds;
            mockProvider.refund = origRefund;
          }

          assert.equal((await Registration.findById(reg.id).lean()).status, "cancelled");
          assert.equal((await Event.findById(ev._id).lean()).approvedCount, 0);
        }

        // Case 3: Local partially_refunded (3000) behind provider snapshot (6000, no refundId)
        {
          const ev = await createCapacityEvent("unsynced-partial-grow");
          const { reg, order } = await seedApprovedForEvent(
            ev,
            "unsynced-partial-grow@example.com",
            "pay_unsynced_grow",
            15000,
          );
          await Payment.findByIdAndUpdate(order.paymentId, {
            status: "partially_refunded",
            refundAmountMinor: 3000,
          });
          gateway.payments.get("pay_unsynced_grow").amount_refunded = 6000;

          const origFetchRefunds = mockProvider.fetchPaymentRefunds;
          mockProvider.fetchPaymentRefunds = undefined;
          try {
            const res = await paymentService.refundPayment({
              paymentId: order.paymentId,
              amountMinor: 9000,
              reason: "Finish refund after partial growth",
              auth: adminAuth,
            });
            assert.equal(res.payment.status, "refunded");
            assert.equal(res.payment.refundAmountMinor, 15000);
          } finally {
            mockProvider.fetchPaymentRefunds = origFetchRefunds;
          }

          assert.equal((await Registration.findById(reg.id).lean()).status, "cancelled");
          assert.equal((await Event.findById(ev._id).lean()).approvedCount, 0);
        }

        // Case 4: Full refund already exists on provider, missing locally
        {
          const ev = await createCapacityEvent("unsynced-full-already");
          const { reg, order } = await seedApprovedForEvent(
            ev,
            "unsynced-full-1@example.com",
            "pay_unsynced_full_1",
            15000,
          );
          const gwPayment = gateway.payments.get("pay_unsynced_full_1");
          gwPayment.amount_refunded = 15000;
          gwPayment.status = "refunded";

          const origRefund = mockProvider.refund.bind(mockProvider);
          let refundCalls = 0;
          mockProvider.refund = async (args) => {
            refundCalls += 1;
            return origRefund(args);
          };

          try {
            await assert.rejects(
              () =>
                paymentService.refundPayment({
                  paymentId: order.paymentId,
                  amountMinor: 15000,
                  reason: "Should reconcile existing full refund without calling gateway",
                  auth: adminAuth,
                }),
              (err) => err.statusCode === 409 && err.details?.code === "REFUND_INSUFFICIENT_BALANCE",
            );
            assert.equal(refundCalls, 0);
          } finally {
            mockProvider.refund = origRefund;
          }

          const payDoc = await Payment.findById(order.paymentId).lean();
          assert.equal(payDoc.status, "refunded");
          assert.equal(payDoc.refundAmountMinor, 15000);
          const regDoc = await Registration.findById(reg.id).lean();
          assert.equal(regDoc.status, "cancelled");
          assert.equal(regDoc.paymentState, "refunded");
          assert.equal((await Event.findById(ev._id).lean()).approvedCount, 0);
        }
      }
    });
  } finally {
    paymentReconciliationService.stopScheduler();
    webhookWorker.stopPolling();
    resetPaymentProviders();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await teardownTestDb();
  }
});
