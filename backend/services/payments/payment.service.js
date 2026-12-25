import crypto from "node:crypto";
import mongoose from "mongoose";
import Payment from "../../models/Payment.js";
import Registration from "../../models/Registration.js";
import Event from "../../models/Event.js";
import Club from "../../models/Club.js";
import WebhookEvent from "../../models/WebhookEvent.js";
import { withTransaction } from "../../utils/transaction.js";
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../utils/errors.js";
import {
  ACCESS_TOKEN_SELECT,
  verifyRegistrationAccess,
} from "../../utils/registration-access.js";
import { canReviewRegistration, getReviewerCode } from "../../policies/registration.policy.js";
import { getEventRegistrationRejectionReason } from "../../utils/event-lifecycle.js";
import { statusEmitter } from "../../utils/statusEmitter.js";
import registrationRepository from "../../repositories/registration.repository.js";
import {
  approveRegistrationAtomically,
  dispatchRegistrationApproval,
} from "../registrations/registration-approval.service.js";
import registrationReviewService from "../registrations/registration-review.service.js";
import { emailService } from "../email/email.service.js";
import { razorpayProvider } from "./razorpay.provider.js";
import {
  canTransitionPaymentStatus,
  computeRefundTotals,
  deriveRegistrationPaymentState,
  fromMinorUnits,
  isActivePaymentAttemptStatus,
  isDowngradeIgnored,
  isPaymentSettledStatus,
  sanitizeFailureMessage,
  sanitizeRefundAttemptId,
  toMinorUnits,
} from "./payment-state.js";
import {
  emitPaymentAlert,
  generateCorrelationId,
  logPaymentEvent,
} from "./payment-logger.js";

const providerRegistry = new Map([["razorpay", razorpayProvider]]);

export function registerPaymentProvider(name, providerInstance) {
  providerRegistry.set(String(name).toLowerCase(), providerInstance);
}

export function getPaymentProvider(name = process.env.PAYMENT_PROVIDER || "razorpay") {
  const normalized = String(name || "razorpay").toLowerCase().trim();
  const provider = providerRegistry.get(normalized);
  if (!provider) {
    throw new AppError(
      `Unsupported payment provider '${normalized}'`,
      500,
      "UNSUPPORTED_PAYMENT_PROVIDER",
    );
  }
  return provider;
}

export function resetPaymentProviders() {
  providerRegistry.clear();
  providerRegistry.set("razorpay", razorpayProvider);
}

const OPEN_REFUND_ATTEMPT_STATUSES = [
  "reserved",
  "provider_accepted",
  "reconciliation_required",
];

function isDefiniteRefundRejection(err) {
  if (!err) return false;
  if (
    err.code === "RAZORPAY_AUTH_FAILED" ||
    err.code === "VALIDATION_ERROR" ||
    err.code === "BAD_REQUEST" ||
    err instanceof BadRequestError
  ) {
    return true;
  }

  const providerHttpStatus = Number(err?.details?.statusCode);
  if (Number.isInteger(providerHttpStatus) && providerHttpStatus >= 100) {
    // 5xx, 408 Request Timeout, and 425 Too Early are ambiguous: the gateway
    // may have accepted or queued the refund.
    if (
      providerHttpStatus >= 500 ||
      providerHttpStatus === 408 ||
      providerHttpStatus === 425
    ) {
      return false;
    }
    if (providerHttpStatus >= 400 && providerHttpStatus < 500) {
      return true;
    }
  }

  const directStatus = Number(err?.statusCode ?? err?.status);
  if (
    err?.code !== "PROVIDER_ERROR" &&
    err?.code !== "RAZORPAY_NETWORK_ERROR" &&
    Number.isInteger(directStatus) &&
    directStatus >= 400 &&
    directStatus < 500 &&
    directStatus !== 408 &&
    directStatus !== 425
  ) {
    return true;
  }

  // Network errors, timeouts, aborts, 5xx, and unclassified errors are treated
  // as uncertain so a refund reservation is never prematurely released.
  return false;
}

function findMatchingOpenRefundAttempts(
  payment,
  {
    refundId = null,
    attemptId = null,
    refundDeltaMinor = 0,
    newlyRefundedMinor = 0,
  } = {},
) {
  if (!payment || !Array.isArray(payment.refundAttempts)) return [];
  const openAttempts = payment.refundAttempts.filter((entry) =>
    OPEN_REFUND_ATTEMPT_STATUSES.includes(entry.status),
  );
  if (openAttempts.length === 0) return [];

  if (refundId) {
    const byRefundId = openAttempts.find(
      (entry) => entry.providerRefundId === refundId,
    );
    if (byRefundId) return [byRefundId];
  }

  if (attemptId) {
    const byAttemptId = openAttempts.find(
      (entry) => entry.attemptId === attemptId,
    );
    if (byAttemptId) return [byAttemptId];
  }

  const delta = Math.max(0, Number(refundDeltaMinor) || 0);
  if (delta > 0) {
    const candidates = openAttempts.filter(
      (entry) =>
        !entry.providerRefundId &&
        Math.max(0, Number(entry.amountMinor) || 0) === delta,
    );
    if (candidates.length === 1) {
      return candidates;
    }
  }

  const observedNew = Math.max(0, Number(newlyRefundedMinor) || 0);
  if (observedNew > 0) {
    const unlinked = openAttempts.filter((entry) => !entry.providerRefundId);
    const exactSingle = unlinked.filter(
      (entry) => Math.max(0, Number(entry.amountMinor) || 0) === observedNew,
    );
    if (exactSingle.length === 1) {
      return exactSingle;
    }
    if (unlinked.length > 0) {
      const totalUnlinked = unlinked.reduce(
        (sum, entry) => sum + Math.max(0, Number(entry.amountMinor) || 0),
        0,
      );
      if (totalUnlinked === observedNew) {
        return unlinked;
      }
    }
  }

  return [];
}

function settleMatchingRefundAttempt(
  payment,
  {
    refundId = null,
    attemptId = null,
    refundDeltaMinor = 0,
    newlyRefundedMinor = 0,
  } = {},
) {
  const matched = findMatchingOpenRefundAttempts(payment, {
    refundId,
    attemptId,
    refundDeltaMinor,
    newlyRefundedMinor,
  });
  if (matched.length === 0) return [];

  const now = new Date();
  let releasedAmount = 0;
  for (const attempt of matched) {
    attempt.status = "applied";
    if (refundId && matched.length === 1 && !attempt.providerRefundId) {
      attempt.providerRefundId = refundId;
    }
    attempt.updatedAt = now;
    releasedAmount += Math.max(0, Number(attempt.amountMinor) || 0);
  }
  payment.reservedRefundAmountMinor = Math.max(
    0,
    (payment.reservedRefundAmountMinor || 0) - releasedAmount,
  );
  payment.markModified("refundAttempts");
  return matched;
}

function failMatchingOpenRefundAttempt(
  payment,
  {
    refundId = null,
    attemptId = null,
    refundDeltaMinor = 0,
    failureMessageSafe = null,
  } = {},
) {
  if (
    refundId &&
    Array.isArray(payment?.refundIds) &&
    payment.refundIds.includes(refundId)
  ) {
    return [];
  }
  const matched = findMatchingOpenRefundAttempts(payment, {
    refundId,
    attemptId,
    refundDeltaMinor,
  });
  if (matched.length === 0) return [];

  const now = new Date();
  let releasedAmount = 0;
  for (const attempt of matched) {
    attempt.status = "failed";
    if (refundId && matched.length === 1 && !attempt.providerRefundId) {
      attempt.providerRefundId = refundId;
    }
    if (failureMessageSafe) {
      attempt.failureMessageSafe = failureMessageSafe;
    }
    attempt.updatedAt = now;
    releasedAmount += Math.max(0, Number(attempt.amountMinor) || 0);
  }
  payment.reservedRefundAmountMinor = Math.max(
    0,
    (payment.reservedRefundAmountMinor || 0) - releasedAmount,
  );
  payment.markModified("refundAttempts");
  return matched;
}

async function releaseRefundReservation({
  paymentId,
  attemptId,
  amountMinor,
  performedBy = "system",
  correlationId = null,
  failureMessageSafe = null,
}) {
  const now = new Date();
  return Payment.findOneAndUpdate(
    {
      _id: paymentId,
      refundAttempts: {
        $elemMatch: { attemptId, status: "reserved" },
      },
    },
    {
      $inc: {
        reservedRefundAmountMinor: -Math.max(0, Number(amountMinor) || 0),
      },
      $set: {
        "refundAttempts.$.status": "failed",
        "refundAttempts.$.failureMessageSafe": failureMessageSafe,
        "refundAttempts.$.updatedAt": now,
      },
      $push: {
        auditHistory: {
          action: "refund_reservation_released",
          fromStatus: null,
          toStatus: "failed",
          performedBy,
          source: "admin_refund",
          note:
            failureMessageSafe || `Released refund reservation ${attemptId}`,
          correlationId,
          metadata: { attemptId, amountMinor },
          timestamp: now,
        },
      },
    },
    { returnDocument: "after" },
  );
}

async function markRefundAttemptForReconciliation({
  paymentId,
  attemptId,
  providerRefundId = null,
  performedBy = "system",
  correlationId = null,
  failureMessageSafe = null,
}) {
  const now = new Date();
  return Payment.updateOne(
    {
      _id: paymentId,
      refundAttempts: {
        $elemMatch: {
          attemptId,
          status: { $in: ["reserved", "provider_accepted"] },
        },
      },
    },
    {
      $set: {
        "refundAttempts.$.status": "reconciliation_required",
        ...(providerRefundId
          ? { "refundAttempts.$.providerRefundId": providerRefundId }
          : {}),
        "refundAttempts.$.failureMessageSafe": failureMessageSafe,
        "refundAttempts.$.updatedAt": now,
      },
      $push: {
        auditHistory: {
          action: "refund_attempt_reconciliation_required",
          fromStatus: null,
          toStatus: "reconciliation_required",
          performedBy,
          source: "admin_refund",
          note:
            failureMessageSafe ||
            `Refund attempt ${attemptId} requires reconciliation`,
          correlationId,
          metadata: { attemptId, providerRefundId },
          timestamp: now,
        },
      },
    },
  );
}

function getPositiveMinorAmount(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function assertParticipantOrClubAccess(reg, { accessToken = null, auth = null }) {
  if (!reg) {
    throw new NotFoundError("Registration not found");
  }

  if (auth) {
    if (auth.role === "platform_admin") return;
    if (canReviewRegistration(auth, reg)) return;
    throw new ForbiddenError("You do not have access to this club registration");
  }

  const accessCheck = verifyRegistrationAccess(reg, accessToken);
  if (!accessCheck.ok) {
    throw new NotFoundError("Registration not found");
  }
}

function buildSafeStatusResponse(reg, payment) {
  return {
    ok: true,
    registrationId: String(reg._id),
    regNo: reg.regNo || null,
    registrationStatus: reg.status,
    paymentState: reg.paymentState || "pending",
    paidAt: reg.paidAt || null,
    amountMajor: payment ? fromMinorUnits(payment.amountMinor) : reg.amount || 0,
    amountMinor: payment ? payment.amountMinor : toMinorUnits(reg.amount || 0),
    currency: payment?.currency || "INR",
    verificationPending:
      Boolean(payment) &&
      ["created", "checkout_started", "authorized", "reconciliation_required"].includes(
        payment.status,
      ),
    payment: payment
      ? {
          id: String(payment._id),
          provider: payment.provider,
          status: payment.status,
          providerOrderId: payment.providerOrderId || null,
          providerPaymentId: payment.providerPaymentId || null,
          providerStatus: payment.providerStatus || null,
          amountMinor: payment.amountMinor,
          amountReceivedMinor: payment.amountReceivedMinor ?? null,
          currency: payment.currency,
          attemptNumber: payment.attemptNumber,
          failureCode: payment.failureCode || null,
          failureMessageSafe: payment.failureMessageSafe || null,
          reconciliationReasonSafe: payment.reconciliationReasonSafe || null,
          capturedAt: payment.capturedAt || null,
          refundedAt: payment.refundedAt || null,
          refundAmountMinor: payment.refundAmountMinor || 0,
          lastProviderSyncAt: payment.lastProviderSyncAt || null,
        }
      : null,
  };
}

function buildStatusEmitterPayload(reg, payment = null) {
  return {
    id: reg._id,
    regNo: reg.regNo || null,
    status: reg.status,
    paymentState: reg.paymentState,
    paymentId: reg.paymentId || payment?._id || null,
    paidAt: reg.paidAt || null,
    amount: reg.amount,
    rejectionReason: reg.rejectionReason || null,
    correctionNote: reg.correctionNote || null,
    waitlistedAt: reg.waitlistedAt || null,
    promotedAt: reg.promotedAt || null,
    cancelledAt: reg.cancelledAt || null,
    cancellationReason: reg.cancellationReason || null,
    studentName: reg.studentName,
    studentEmail: reg.studentEmail,
    studentPhone: reg.studentPhone,
    college: reg.college,
    createdAt: reg.createdAt,
    event: reg.event,
    club: reg.club,
    history: reg.history || [],
    payment: payment
      ? {
          id: String(payment._id),
          status: payment.status,
          provider: payment.provider,
          providerOrderId: payment.providerOrderId,
          providerPaymentId: payment.providerPaymentId,
          amountMinor: payment.amountMinor,
          currency: payment.currency,
          failureMessageSafe: payment.failureMessageSafe,
        }
      : null,
  };
}

function buildReusedOrderResponse({ reg, event, payment, publicConfig, provider }) {
  return {
    ok: true,
    reused: true,
    paymentId: String(payment._id),
    registrationId: String(reg._id),
    provider: provider.name,
    keyId: publicConfig.keyId,
    mode: publicConfig.mode,
    orderId: payment.providerOrderId,
    amountMinor: payment.amountMinor,
    amountMajor: fromMinorUnits(payment.amountMinor),
    currency: payment.currency,
    receipt: payment.receipt,
    status: payment.status,
    paymentState: reg.paymentState || "pending",
    checkout: {
      name: reg.club?.name || "Zephyr Event",
      description: event.name,
      order_id: payment.providerOrderId,
      amount: payment.amountMinor,
      currency: payment.currency,
      prefill: {
        name: reg.studentName,
        email: reg.studentEmail,
        contact: reg.studentPhone || "",
      },
      notes: {
        registrationId: String(reg._id),
        eventId: String(event._id),
        clubId: String(event.club),
      },
    },
  };
}

export async function dispatchPostCommitPaymentEffects(effects) {
  if (!effects || !effects.registration) return;

  const { registration, payment, emailType, reason, providerEventId, refundId, disputeId } = effects;
  const regId = String(registration._id || registration.id);

  try {
    const populatedReg = await Registration.findById(regId)
      .populate("event", "name slug date venue fee description capacity approvedCount waitlistedCount waitlistEnabled")
      .populate("club", "name slug email")
      .lean();

    if (populatedReg) {
      statusEmitter.emitStatusUpdate(
        regId,
        buildStatusEmitterPayload(populatedReg, payment),
      );
      if (effects.autoApprovalEvent && populatedReg.status === "approved") {
        dispatchRegistrationApproval(
          populatedReg,
          populatedReg.event,
          populatedReg.club,
        );
      }
    }

    if (!emailType) return;

    const eventDoc = populatedReg?.event || (await Event.findById(registration.event).lean());
    const clubDoc = populatedReg?.club || (await Club.findById(registration.club).lean());
    const regTarget = populatedReg || registration;

    if (emailType === "captured") {
      await emailService.sendPaymentCaptured(regTarget, eventDoc, clubDoc, payment, {
        providerEventId,
      });
    } else if (emailType === "refunded" || emailType === "disputed") {
      await emailService.sendPaymentRefundOrDispute(
        regTarget,
        eventDoc,
        clubDoc,
        payment,
        reason,
        { providerEventId, refundId, disputeId },
      );
    }

    if (Array.isArray(effects.promotedRegistrations) && effects.promotedRegistrations.length > 0) {
      await registrationReviewService.notifyPromotedRegistrations(
        effects.promotedRegistrations,
      );
    }
  } catch (err) {
    logPaymentEvent("error", "post_commit_effect_failed", {
      registrationId: regId,
      paymentId: payment?._id ? String(payment._id) : null,
      emailType,
      error: err?.message,
    });
  }
}

export const paymentService = {
  async createOrderForRegistration({
    registrationId,
    accessToken = null,
    auth = null,
    providerName = process.env.PAYMENT_PROVIDER || "razorpay",
    correlationId = generateCorrelationId("ord"),
  }) {
    if (!mongoose.Types.ObjectId.isValid(String(registrationId || ""))) {
      throw new NotFoundError("Registration not found");
    }

    const reg = await Registration.findById(registrationId)
      .select(ACCESS_TOKEN_SELECT)
      .populate("event")
      .populate("club");

    assertParticipantOrClubAccess(reg, { accessToken, auth });

    const event = await Event.findById(reg.event?._id || reg.event);
    if (!event) {
      throw new NotFoundError("Event not found");
    }

    const rejectionReason = getEventRegistrationRejectionReason(event);
    if (rejectionReason) {
      throw new AppError(
        rejectionReason.error,
        rejectionReason.statusCode,
        rejectionReason.code,
      );
    }

    if (["cancelled", "rejected"].includes(reg.status)) {
      throw new ConflictError(
        `Cannot initiate payment for a ${reg.status} registration`,
        { code: "REGISTRATION_FINALIZED" },
      );
    }

    if (reg.status === "waitlisted") {
      throw new ConflictError(
        "Waitlisted registrations cannot initiate payment until promoted",
        { code: "WAITLIST_PAYMENT_NOT_ALLOWED" },
      );
    }

    if (reg.paymentState === "paid") {
      throw new ConflictError(
        "Payment has already been captured for this registration",
        { code: "PAYMENT_ALREADY_PAID" },
      );
    }

    // Calculate amount exclusively from MongoDB Event document
    const amountMinor = toMinorUnits(event.fee);
    const currency = "INR";

    if (amountMinor <= 0) {
      throw new BadRequestError("This event is free and does not require payment", {
        code: "FREE_EVENT_NO_PAYMENT",
      });
    }

    if (amountMinor < 100) {
      throw new BadRequestError("Minimum payment amount is 100 paise (₹1.00)", {
        code: "AMOUNT_BELOW_MINIMUM",
      });
    }

    const provider = getPaymentProvider(providerName);
    const publicConfig = provider.getPublicConfig();

    const existingAttempts = await Payment.find({
      registrationId: reg._id,
      provider: provider.name,
    }).sort({ attemptNumber: -1 });

    const settledAttempt = existingAttempts.find((p) =>
      isPaymentSettledStatus(p.status),
    );
    if (settledAttempt) {
      throw new ConflictError(
        "A settled payment already exists for this registration",
        { code: "PAYMENT_ALREADY_SETTLED" },
      );
    }

    const authorizedAttempt = existingAttempts.find(
      (p) => p.status === "authorized",
    );
    if (authorizedAttempt) {
      throw new ConflictError(
        "A payment authorization is currently pending confirmation",
        { code: "PAYMENT_AUTHORIZATION_PENDING" },
      );
    }

    const activeCheckoutAttempt = existingAttempts.find(
      (p) =>
        isActivePaymentAttemptStatus(p.status) &&
        p.providerOrderId &&
        p.amountMinor === amountMinor &&
        p.currency === currency,
    );

    if (activeCheckoutAttempt) {
      logPaymentEvent("info", "payment_order_reused", {
        correlationId,
        registrationId: String(reg._id),
        paymentId: String(activeCheckoutAttempt._id),
        providerOrderId: activeCheckoutAttempt.providerOrderId,
      });

      return buildReusedOrderResponse({
        reg,
        event,
        payment: activeCheckoutAttempt,
        publicConfig,
        provider,
      });
    }

    // Cancel stale attempts: outdated amount/currency, or an abandoned
    // in-flight create (no provider order after a short lease) that would
    // otherwise block new orders forever.
    for (const stale of existingAttempts) {
      const isOutdated =
        stale.providerOrderId &&
        (stale.amountMinor !== amountMinor || stale.currency !== currency);
      const ageMs = stale.updatedAt
        ? Date.now() - new Date(stale.updatedAt).getTime()
        : Number.POSITIVE_INFINITY;
      const isAbandoned = !stale.providerOrderId && ageMs > 30_000;
      if (isActivePaymentAttemptStatus(stale.status) && (isOutdated || isAbandoned)) {
        const previousStatus = stale.status;
        stale.status = "cancelled";
        stale.auditHistory.push({
          action: "attempt_superseded",
          fromStatus: previousStatus,
          toStatus: "cancelled",
          performedBy: auth ? getReviewerCode(auth) : "participant",
          source: "order_creation",
          note: "Superseded by new payment attempt",
          correlationId,
          timestamp: new Date(),
        });
        await stale.save();
      }
    }

    const nextAttemptNumber = (existingAttempts[0]?.attemptNumber || 0) + 1;
    const idempotencyKey = `pay_${String(reg._id)}_a${nextAttemptNumber}_${crypto.randomUUID()}`;
    const receipt = `zeph_${String(reg._id).slice(-10)}_${nextAttemptNumber}`;

    let payment;
    try {
      payment = await Payment.create({
        registrationId: reg._id,
        clubId: event.club,
        eventId: event._id,
        provider: provider.name,
        status: "created",
        amountMinor,
        currency,
        receipt,
        idempotencyKey,
        attemptNumber: nextAttemptNumber,
        metadataVersion: 1,
        auditHistory: [
          {
            action: "payment_attempt_created",
            fromStatus: null,
            toStatus: "created",
            performedBy: auth ? getReviewerCode(auth) : "participant",
            source: "api",
            note: `Attempt #${nextAttemptNumber} initialized`,
            correlationId,
            timestamp: new Date(),
          },
        ],
      });
    } catch (createErr) {
      if (createErr?.code !== 11000) throw createErr;

      // Another request won the in-flight attempt race. Wait briefly for its
      // provider order to exist, then reuse it instead of opening a second one.
      for (let waitAttempt = 0; waitAttempt < 10; waitAttempt++) {
        const winner = await Payment.findOne({
          registrationId: reg._id,
          provider: provider.name,
          status: { $in: ["created", "checkout_started", "authorized"] },
        }).sort({ attemptNumber: -1 });

        if (winner?.providerOrderId) {
          logPaymentEvent("info", "payment_order_reused_after_race", {
            correlationId,
            registrationId: String(reg._id),
            paymentId: String(winner._id),
            providerOrderId: winner.providerOrderId,
          });
          return buildReusedOrderResponse({
            reg,
            event,
            payment: winner,
            publicConfig,
            provider,
          });
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }

      throw new ConflictError(
        "A payment order is already being created for this registration",
        { code: "PAYMENT_ORDER_IN_PROGRESS" },
      );
    }

    let createdOrder;
    try {
      createdOrder = await provider.createPayment({
        amountMinor,
        currency,
        receipt,
        idempotencyKey,
        notes: {
          registrationId: String(reg._id),
          registrationPublicId: reg.regNo || String(reg._id),
          eventId: String(event._id),
          clubId: String(event.club),
          schemaVersion: "1",
        },
      });
    } catch (providerErr) {
      payment.status = "failed";
      payment.failureCode = providerErr?.details?.providerCode || providerErr?.code || "ORDER_CREATE_FAILED";
      payment.failureMessageSafe = sanitizeFailureMessage(
        providerErr?.message,
        "Unable to initialize payment order",
      );
      payment.auditHistory.push({
        action: "order_creation_failed",
        fromStatus: "created",
        toStatus: "failed",
        performedBy: "system",
        source: "provider_api",
        note: payment.failureMessageSafe,
        correlationId,
        timestamp: new Date(),
      });
      await payment.save();
      throw providerErr;
    }

    payment.providerOrderId = createdOrder.providerOrderId;
    payment.providerStatus = createdOrder.providerStatus || "created";
    payment.status = "checkout_started";
    payment.lastProviderSyncAt = new Date();
    payment.auditHistory.push({
      action: "provider_order_created",
      fromStatus: "created",
      toStatus: "checkout_started",
      performedBy: auth ? getReviewerCode(auth) : "participant",
      source: "provider_api",
      note: `Order ${createdOrder.providerOrderId} created`,
      correlationId,
      timestamp: new Date(),
    });
    await payment.save();

    reg.paymentId = payment._id;
    if (reg.paymentState !== "manual_review") {
      reg.paymentState = "pending";
    }
    reg.amount = fromMinorUnits(amountMinor);
    if (!Array.isArray(reg.history)) reg.history = [];
    reg.history.push({
      action: "payment_order_created",
      status: reg.status,
      performedBy: "participant",
      note: `Payment order ${createdOrder.providerOrderId} created for ₹${fromMinorUnits(amountMinor)}`,
      timestamp: new Date(),
    });
    await reg.save();

    logPaymentEvent("info", "payment_order_created", {
      correlationId,
      registrationId: String(reg._id),
      paymentId: String(payment._id),
      clubId: String(event.club),
      eventId: String(event._id),
      providerOrderId: payment.providerOrderId,
      amountMinor,
      currency,
    });

    return {
      ok: true,
      reused: false,
      paymentId: String(payment._id),
      registrationId: String(reg._id),
      provider: provider.name,
      keyId: publicConfig.keyId,
      mode: publicConfig.mode,
      orderId: payment.providerOrderId,
      amountMinor: payment.amountMinor,
      amountMajor: fromMinorUnits(payment.amountMinor),
      currency: payment.currency,
      receipt: payment.receipt,
      status: payment.status,
      paymentState: reg.paymentState,
      checkout: {
        name: reg.club?.name || "Zephyr Event",
        description: event.name,
        order_id: payment.providerOrderId,
        amount: payment.amountMinor,
        currency: payment.currency,
        prefill: {
          name: reg.studentName,
          email: reg.studentEmail,
          contact: reg.studentPhone || "",
        },
        notes: {
          registrationId: String(reg._id),
          eventId: String(event._id),
          clubId: String(event.club),
        },
      },
    };
  },

  async confirmAttemptCallback({
    registrationId,
    accessToken = null,
    auth = null,
    body = {},
    correlationId = generateCorrelationId("cb"),
  }) {
    if (!mongoose.Types.ObjectId.isValid(String(registrationId || ""))) {
      throw new NotFoundError("Registration not found");
    }

    const reg = await Registration.findById(registrationId).select(ACCESS_TOKEN_SELECT);
    assertParticipantOrClubAccess(reg, { accessToken, auth });

    const submittedOrderId =
      typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id.trim() : "";
    const submittedPaymentId =
      typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id.trim() : "";
    const submittedSignature =
      typeof body?.razorpay_signature === "string" ? body.razorpay_signature.trim() : "";

    if (!submittedOrderId || !submittedPaymentId || !submittedSignature) {
      throw new BadRequestError(
        "razorpay_order_id, razorpay_payment_id, and razorpay_signature are required",
      );
    }

    // Load payment record by submitted providerOrderId scoped strictly to this registration
    const payment = await Payment.findOne({
      registrationId: reg._id,
      provider: "razorpay",
      providerOrderId: submittedOrderId,
    });

    if (!payment) {
      throw new NotFoundError("Payment attempt not found for this registration");
    }

    const provider = getPaymentProvider(payment.provider);

    let snapshot;
    try {
      snapshot = await provider.verifyBrowserCallback({
        dbOrderId: payment.providerOrderId,
        submittedOrderId,
        paymentId: submittedPaymentId,
        signature: submittedSignature,
        expectedAmountMinor: payment.amountMinor,
        expectedCurrency: payment.currency,
      });
    } catch (verifyErr) {
      logPaymentEvent("warn", "browser_callback_verification_failed", {
        correlationId,
        registrationId: String(reg._id),
        paymentId: String(payment._id),
        code: verifyErr?.code,
      });

      if (
        verifyErr?.code === "PAYMENT_AMOUNT_MISMATCH" ||
        verifyErr?.code === "PAYMENT_CURRENCY_MISMATCH"
      ) {
        emitPaymentAlert("AMOUNT_CURRENCY_MISMATCH", {
          correlationId,
          source: "browser_callback",
          registrationId: String(reg._id),
          paymentId: String(payment._id),
          clubId: String(payment.clubId),
        });
        const previousStatus = payment.status;
        payment.reconciliationReasonSafe = sanitizeFailureMessage(verifyErr.message);
        if (!["refunded", "disputed"].includes(previousStatus)) {
          payment.status = "reconciliation_required";
        }
        payment.auditHistory.push({
          action: "callback_mismatch_flagged",
          fromStatus: previousStatus,
          toStatus: payment.status,
          performedBy: "system",
          source: "browser_callback",
          note: payment.reconciliationReasonSafe,
          correlationId,
          timestamp: new Date(),
        });
        if (!["paid", "refunded", "disputed"].includes(reg.paymentState)) {
          reg.paymentState = "manual_review";
        }
        await payment.save();
        await reg.save();
      }
      throw verifyErr;
    }

    // Check that submittedPaymentId does not belong to another registration
    const conflictingPayment = await Payment.findOne({
      provider: payment.provider,
      providerPaymentId: submittedPaymentId,
      registrationId: { $ne: reg._id },
    });

    if (conflictingPayment) {
      emitPaymentAlert("DUPLICATE_PROVIDER_PAYMENT_ID", {
        correlationId,
        source: "browser_callback",
        registrationId: String(reg._id),
        paymentId: String(payment._id),
        conflictingRegistrationId: String(conflictingPayment.registrationId),
      });
      const previousStatus = payment.status;
      payment.reconciliationReasonSafe =
        "Provider payment ID already linked to another registration";
      if (!["refunded", "disputed"].includes(previousStatus)) {
        payment.status = "reconciliation_required";
      }
      payment.auditHistory.push({
        action: "duplicate_payment_id_detected",
        fromStatus: previousStatus,
        toStatus: payment.status,
        performedBy: "system",
        source: "browser_callback",
        note: payment.reconciliationReasonSafe,
        correlationId,
        timestamp: new Date(),
      });
      if (!["paid", "refunded", "disputed"].includes(reg.paymentState)) {
        reg.paymentState = "manual_review";
      }
      await payment.save();
      await reg.save();

      throw new ConflictError(
        "Payment reference is flagged for manual reconciliation",
        { code: "DUPLICATE_PROVIDER_PAYMENT_ID" },
      );
    }

    // Never mark captured solely from browser callback!
    // Only record UX signal & authoritative provider status snapshot while waiting for webhook.
    payment.providerStatus = snapshot.providerStatus || payment.providerStatus;
    payment.lastProviderSyncAt = new Date();
    payment.auditHistory.push({
      action: "browser_callback_verified",
      fromStatus: payment.status,
      toStatus: payment.status,
      performedBy: "participant",
      source: "browser_callback",
      note: `Browser callback signature verified (provider status: ${snapshot.providerStatus || "unknown"}); awaiting verified webhook`,
      correlationId,
      timestamp: new Date(),
    });
    await payment.save();

    const isAlreadyPaid = reg.paymentState === "paid" && payment.status === "captured";

    logPaymentEvent("info", "browser_callback_accepted_pending_webhook", {
      correlationId,
      registrationId: String(reg._id),
      paymentId: String(payment._id),
      isAlreadyPaid,
    });

    return {
      ok: true,
      verificationPending: !isAlreadyPaid,
      message: isAlreadyPaid
        ? "Payment confirmed"
        : "Payment verification pending",
      paymentState: reg.paymentState || "pending",
      paymentStatus: payment.status,
      registrationStatus: reg.status,
      paymentId: String(payment._id),
    };
  },

  async getPaymentStatus({ registrationId, accessToken = null, auth = null }) {
    if (!mongoose.Types.ObjectId.isValid(String(registrationId || ""))) {
      throw new NotFoundError("Registration not found");
    }

    const reg = await Registration.findById(registrationId).select(ACCESS_TOKEN_SELECT);
    assertParticipantOrClubAccess(reg, { accessToken, auth });

    let payment = null;
    if (reg.paymentId) {
      payment = await Payment.findById(reg.paymentId);
    }
    if (!payment) {
      payment = await Payment.findOne({ registrationId: reg._id }).sort({
        attemptNumber: -1,
      });
    }

    return buildSafeStatusResponse(reg, payment);
  },

  /**
   * Shared monotonic, idempotent payment state transition used by BOTH
   * async webhook workers and scheduled/manual reconciliation.
   */
  async applyProviderEventToPayment({
    provider,
    normalizedEvent,
    authoritativeSnapshot = null,
    webhookEventId = null,
    source = "webhook",
    performedBy = "system",
    correlationId = generateCorrelationId("tx"),
    session = null,
  }) {
    const providerName = provider?.name || normalizedEvent?.provider || "razorpay";
    const eventType = normalizedEvent?.eventType || "reconcile";

    if (normalizedEvent?.targetStatus === "ignored") {
      return { outcome: "ignored", reason: "UNHANDLED_EVENT_TYPE", emailEffect: null };
    }

    // 1. Resolve Payment record
    let payment = null;
    const findOpts = session ? { session } : {};

    if (normalizedEvent.providerOrderId) {
      payment = await Payment.findOne(
        {
          provider: providerName,
          providerOrderId: normalizedEvent.providerOrderId,
        },
        null,
        findOpts,
      );
    }

    if (!payment && normalizedEvent.providerPaymentId) {
      payment = await Payment.findOne(
        {
          provider: providerName,
          providerPaymentId: normalizedEvent.providerPaymentId,
        },
        null,
        findOpts,
      );
    }

    if (
      !payment &&
      normalizedEvent.notes?.registrationId &&
      mongoose.Types.ObjectId.isValid(String(normalizedEvent.notes.registrationId))
    ) {
      payment = await Payment.findOne(
        {
          registrationId: normalizedEvent.notes.registrationId,
          provider: providerName,
        },
        null,
        { sort: { attemptNumber: -1 }, ...findOpts },
      );
    }

    if (!payment) {
      return { outcome: "ignored", reason: "PAYMENT_RECORD_NOT_FOUND", emailEffect: null };
    }

    const regQuery = Registration.findById(payment.registrationId);
    if (session) regQuery.session(session);
    const reg = await regQuery;
    if (!reg) {
      return { outcome: "failed", reason: "REGISTRATION_NOT_FOUND", emailEffect: null };
    }

    // 2. Authoritative provider fetch for capture/order.paid (e.g. out-of-order capture before authorized)
    let snapshot = authoritativeSnapshot;
    if (
      !snapshot &&
      normalizedEvent.requiresAuthoritativeFetch &&
      provider &&
      typeof provider.fetchPayment === "function"
    ) {
      if (normalizedEvent.providerPaymentId) {
        snapshot = await provider.fetchPayment(normalizedEvent.providerPaymentId);
      } else if (
        payment.providerOrderId &&
        typeof provider.fetchOrderPayments === "function"
      ) {
        const orderPayments = await provider.fetchOrderPayments(payment.providerOrderId);
        snapshot =
          orderPayments.find((p) => p.status === "captured") ||
          orderPayments[0] ||
          null;
      }
    }

    const effectivePaymentId =
      snapshot?.providerPaymentId ||
      normalizedEvent.providerPaymentId ||
      payment.providerPaymentId ||
      null;
    const effectiveOrderId =
      snapshot?.providerOrderId ||
      normalizedEvent.providerOrderId ||
      payment.providerOrderId ||
      null;
    const effectiveAmountMinor =
      typeof snapshot?.amountMinor === "number" && snapshot.amountMinor > 0
        ? snapshot.amountMinor
        : normalizedEvent.amountMinor;
    const effectiveCurrency = String(
      snapshot?.currency || normalizedEvent.currency || payment.currency,
    ).toUpperCase();
    const effectiveNotes =
      snapshot?.notes && Object.keys(snapshot.notes).length > 0
        ? snapshot.notes
        : normalizedEvent.notes || {};
    const effectiveProviderStatus =
      snapshot?.providerStatus || normalizedEvent.providerStatus || payment.providerStatus;

    let targetStatus = normalizedEvent.targetStatus;
    if (snapshot?.status && normalizedEvent.requiresAuthoritativeFetch) {
      if (snapshot.status === "captured") {
        targetStatus = "captured";
      } else if (snapshot.status === "authorized") {
        targetStatus = "authorized";
      } else if (snapshot.status === "failed") {
        targetStatus = "failed";
      } else if (snapshot.status === "refunded" || snapshot.status === "partially_refunded") {
        targetStatus = snapshot.status;
      }
    }

    // 3. Duplicate providerPaymentId across another registration check
    if (effectivePaymentId) {
      const conflictQuery = Payment.findOne({
        provider: providerName,
        providerPaymentId: effectivePaymentId,
        registrationId: { $ne: payment.registrationId },
      });
      if (session) conflictQuery.session(session);
      const duplicatePaymentOwner = await conflictQuery;

      if (duplicatePaymentOwner) {
        emitPaymentAlert("DUPLICATE_PROVIDER_PAYMENT_ID", {
          correlationId,
          source,
          webhookEventId,
          paymentId: String(payment._id),
          registrationId: String(payment.registrationId),
          conflictingRegistrationId: String(duplicatePaymentOwner.registrationId),
          clubId: String(payment.clubId),
        });

        const prevStatus = payment.status;
        payment.status = "reconciliation_required";
        payment.reconciliationReasonSafe =
          "Provider payment ID already belongs to another registration";
        payment.lastProviderSyncAt = new Date();
        payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
        payment.auditHistory.push({
          action: "duplicate_provider_payment_id",
          fromStatus: prevStatus,
          toStatus: "reconciliation_required",
          performedBy,
          source,
          note: payment.reconciliationReasonSafe,
          correlationId,
          providerEventId: webhookEventId,
          timestamp: new Date(),
        });
        await payment.save({ session });

        if (!["paid", "refunded", "disputed"].includes(reg.paymentState)) {
          reg.paymentState = "manual_review";
        }
        if (!Array.isArray(reg.history)) reg.history = [];
        reg.history.push({
          action: "payment_reconciliation_required",
          status: reg.status,
          performedBy,
          note: payment.reconciliationReasonSafe,
          timestamp: new Date(),
        });
        await reg.save({ session });

        return {
          outcome: "reconciliation_required",
          reason: "DUPLICATE_PROVIDER_PAYMENT_ID",
          payment,
          registration: reg,
          emailEffect: null,
        };
      }
    }

    // 4. Refund failed is recorded as an audit entry without changing payment status
    if (targetStatus === "refund_failed_audit") {
      const failureNote =
        normalizedEvent.failureMessageSafe || "Refund failed at gateway";
      const releasedAttempts = failMatchingOpenRefundAttempt(payment, {
        refundId: normalizedEvent.refundId || null,
        attemptId:
          normalizedEvent.refundAttemptId ||
          normalizedEvent.notes?.attemptId ||
          null,
        refundDeltaMinor:
          normalizedEvent.refundDeltaMinor ?? normalizedEvent.amountMinor ?? 0,
        failureMessageSafe: failureNote,
      });
      payment.lastProviderSyncAt = new Date();
      payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
      payment.auditHistory.push({
        action: "refund_failed",
        fromStatus: payment.status,
        toStatus: payment.status,
        performedBy,
        source,
        note: failureNote,
        correlationId,
        providerEventId: webhookEventId,
        metadata:
          releasedAttempts.length > 0
            ? {
                releasedAttemptIds: releasedAttempts.map((a) => a.attemptId),
                refundId: normalizedEvent.refundId || null,
              }
            : null,
        timestamp: new Date(),
      });
      await payment.save({ session });

      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "payment_refund_failed",
        status: reg.status,
        performedBy,
        note: normalizedEvent.failureMessageSafe || "Refund failed at gateway",
        timestamp: new Date(),
      });
      await reg.save({ session });

      return {
        outcome: "processed",
        payment,
        registration: reg,
        emailEffect: null,
      };
    }

    // 5. Strict invariant checks for order/amount/currency/metadata/cancellation
    const mismatchReasons = [];
    if (
      effectiveOrderId &&
      payment.providerOrderId &&
      effectiveOrderId !== payment.providerOrderId
    ) {
      mismatchReasons.push("Provider order ID mismatch");
    }

    if (
      ["authorized", "captured"].includes(targetStatus) &&
      typeof effectiveAmountMinor === "number" &&
      effectiveAmountMinor !== payment.amountMinor
    ) {
      mismatchReasons.push(
        `Amount mismatch: expected ${payment.amountMinor} minor units, got ${effectiveAmountMinor}`,
      );
    }

    if (
      effectiveCurrency &&
      effectiveCurrency !== payment.currency
    ) {
      mismatchReasons.push(
        `Currency mismatch: expected ${payment.currency}, got ${effectiveCurrency}`,
      );
    }

    if (
      effectiveNotes?.registrationId &&
      String(effectiveNotes.registrationId) !== String(payment.registrationId)
    ) {
      mismatchReasons.push("Metadata registrationId mismatch");
    }

    if (
      effectiveNotes?.eventId &&
      String(effectiveNotes.eventId) !== String(payment.eventId)
    ) {
      mismatchReasons.push("Metadata eventId mismatch");
    }

    if (
      effectiveNotes?.clubId &&
      String(effectiveNotes.clubId) !== String(payment.clubId)
    ) {
      mismatchReasons.push("Metadata clubId mismatch");
    }

    if (targetStatus === "captured" && ["cancelled", "rejected"].includes(reg.status)) {
      emitPaymentAlert("CAPTURE_ON_FINALIZED_REGISTRATION", {
        correlationId,
        source,
        webhookEventId,
        paymentId: String(payment._id),
        registrationId: String(payment.registrationId),
        clubId: String(payment.clubId),
        registrationStatus: reg.status,
      });
      mismatchReasons.push(
        `Payment captured for a ${reg.status} registration`,
      );
    }

    if (mismatchReasons.length > 0) {
      const reasonText = sanitizeFailureMessage(mismatchReasons.join("; "));
      emitPaymentAlert("AMOUNT_CURRENCY_MISMATCH", {
        correlationId,
        source,
        webhookEventId,
        paymentId: String(payment._id),
        registrationId: String(payment.registrationId),
        clubId: String(payment.clubId),
        reason: reasonText,
      });

      const prevStatus = payment.status;
      payment.status = "reconciliation_required";
      payment.reconciliationReasonSafe = reasonText;
      payment.providerStatus = effectiveProviderStatus;
      if (typeof effectiveAmountMinor === "number") {
        payment.amountReceivedMinor = effectiveAmountMinor;
      }
      payment.lastProviderSyncAt = new Date();
      payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
      payment.auditHistory.push({
        action: "invariant_mismatch_detected",
        fromStatus: prevStatus,
        toStatus: "reconciliation_required",
        performedBy,
        source,
        note: reasonText,
        correlationId,
        providerEventId: webhookEventId,
        timestamp: new Date(),
      });
      await payment.save({ session });

      if (!["paid", "refunded", "disputed"].includes(reg.paymentState)) {
        reg.paymentState = "manual_review";
      }
      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "payment_reconciliation_required",
        status: reg.status,
        performedBy,
        note: reasonText,
        timestamp: new Date(),
      });
      await reg.save({ session });

      return {
        outcome: "reconciliation_required",
        reason: reasonText,
        payment,
        registration: reg,
        emailEffect: null,
      };
    }

    // 6. Monotonic transition & out-of-order downgrade protection
    if (
      payment.status === "disputed" &&
      payment.disputeId &&
      targetStatus === "captured" &&
      !normalizedEvent.disputeResolved
    ) {
      // Reconciliation must not erase an open dispute just because the
      // provider's payment entity still reports "captured".
      targetStatus = "disputed";
    }

    let refundTotals = null;
    const refundAttemptId =
      sanitizeRefundAttemptId(normalizedEvent.refundAttemptId) ||
      sanitizeRefundAttemptId(normalizedEvent.notes?.attemptId) ||
      null;
    if (targetStatus === "refunded" || targetStatus === "partially_refunded") {
      const refundAlreadyRecorded = Boolean(
        normalizedEvent.refundId &&
          Array.isArray(payment.refundIds) &&
          payment.refundIds.includes(normalizedEvent.refundId),
      );
      const authoritativeCumulativeMinor =
        getPositiveMinorAmount(normalizedEvent.refundCumulativeMinor) ??
        getPositiveMinorAmount(snapshot?.amountRefundedMinor);
      refundTotals = computeRefundTotals({
        currentRefundedMinor: payment.refundAmountMinor,
        refundDeltaMinor:
          normalizedEvent.refundDeltaMinor ?? normalizedEvent.refundAmountMinor,
        cumulativeRefundedMinor: authoritativeCumulativeMinor,
        paymentAmountMinor: payment.amountMinor,
        applyDelta: !refundAlreadyRecorded,
      });
      targetStatus = refundTotals.isFullRefund
        ? "refunded"
        : "partially_refunded";
    }

    if (isDowngradeIgnored(payment.status, targetStatus)) {
      payment.lastProviderSyncAt = new Date();
      payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
      payment.auditHistory.push({
        action: "ignored_out_of_order_downgrade",
        fromStatus: payment.status,
        toStatus: payment.status,
        performedBy,
        source,
        note: `Ignored out-of-order '${eventType}' (${targetStatus}) while payment is '${payment.status}'`,
        correlationId,
        providerEventId: webhookEventId,
        timestamp: new Date(),
      });
      await payment.save({ session });
      return {
        outcome: "ignored_downgrade",
        payment,
        registration: reg,
        emailEffect: null,
      };
    }

    if (!canTransitionPaymentStatus(payment.status, targetStatus)) {
      const previousStatus = payment.status;

      if (targetStatus === "captured") {
        // A provider capture is authoritative even if the local state machine
        // says otherwise (e.g. a failed attempt later captured on the same
        // order). Never drop it silently.
        emitPaymentAlert("CAPTURE_AFTER_ILLEGAL_STATE", {
          correlationId,
          source,
          webhookEventId,
          paymentId: String(payment._id),
          registrationId: String(payment.registrationId),
          clubId: String(payment.clubId),
          fromStatus: previousStatus,
        });

        payment.status = "reconciliation_required";
        payment.reconciliationReasonSafe =
          `Capture received while payment was '${previousStatus}'`;
        payment.lastProviderSyncAt = new Date();
        payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
        payment.auditHistory.push({
          action: "capture_after_illegal_state",
          fromStatus: previousStatus,
          toStatus: "reconciliation_required",
          performedBy,
          source,
          note: payment.reconciliationReasonSafe,
          correlationId,
          providerEventId: webhookEventId,
          timestamp: new Date(),
        });
        await payment.save({ session });

        if (!["paid", "refunded", "disputed"].includes(reg.paymentState)) {
          reg.paymentState = "manual_review";
        }
        if (!Array.isArray(reg.history)) reg.history = [];
        reg.history.push({
          action: "payment_reconciliation_required",
          status: reg.status,
          performedBy,
          note: payment.reconciliationReasonSafe,
          timestamp: new Date(),
        });
        await reg.save({ session });

        return {
          outcome: "reconciliation_required",
          reason: "CAPTURE_AFTER_ILLEGAL_STATE",
          payment,
          registration: reg,
          emailEffect: null,
        };
      }

      payment.auditHistory.push({
        action: "ignored_illegal_transition",
        fromStatus: previousStatus,
        toStatus: targetStatus,
        performedBy,
        source,
        note: `Ignored illegal transition '${previousStatus}' -> '${targetStatus}'`,
        correlationId,
        providerEventId: webhookEventId,
        timestamp: new Date(),
      });
      await payment.save({ session });

      return {
        outcome: "ignored_illegal_transition",
        payment,
        registration: reg,
        emailEffect: null,
      };
    }

    // 7. Idempotent capture check
    const alreadyCaptured =
      payment.status === "captured" &&
      targetStatus === "captured" &&
      reg.paymentState === "paid";

    if (alreadyCaptured) {
      payment.lastProviderSyncAt = new Date();
      payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
      await payment.save({ session });
      return {
        outcome: "already_captured",
        payment,
        registration: reg,
        emailEffect: null,
      };
    }

    const refundTotalUnchanged =
      !refundTotals ||
      refundTotals.totalRefundedMinor <= (payment.refundAmountMinor || 0);
    const alreadyRefunded =
      ((payment.status === "refunded" && targetStatus === "refunded") ||
        (payment.status === "partially_refunded" && targetStatus === "partially_refunded")) &&
      refundTotalUnchanged &&
      (!normalizedEvent.refundId ||
        (Array.isArray(payment.refundIds) &&
          payment.refundIds.includes(normalizedEvent.refundId)));

    if (alreadyRefunded) {
      settleMatchingRefundAttempt(payment, {
        refundId: normalizedEvent.refundId || null,
        attemptId: refundAttemptId,
      });
      payment.lastProviderSyncAt = new Date();
      payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
      await payment.save({ session });
      return {
        outcome: "already_refunded",
        payment,
        registration: reg,
        emailEffect: null,
      };
    }

    const alreadyDisputed =
      payment.status === "disputed" &&
      targetStatus === "disputed" &&
      (!normalizedEvent.disputeId || payment.disputeId === normalizedEvent.disputeId);

    if (alreadyDisputed) {
      payment.lastProviderSyncAt = new Date();
      payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;
      await payment.save({ session });
      return {
        outcome: "already_disputed",
        payment,
        registration: reg,
        emailEffect: null,
      };
    }

    // 8. Apply monotonic transition
    const previousStatus = payment.status;
    payment.status = targetStatus;
    payment.providerStatus = effectiveProviderStatus;
    if (effectivePaymentId) {
      // Keep the stored provider payment ID aligned with the authoritative
      // snapshot so later refunds target the captured payment, not a stale one.
      payment.providerPaymentId = effectivePaymentId;
    }
    payment.lastProviderSyncAt = new Date();
    payment.lastWebhookEventId = webhookEventId || payment.lastWebhookEventId;

    let emailEffect = null;

    // A stale attempt (an older Payment than the one currently linked to the
    // registration) may never overwrite registration-level payment state.
    const isCurrentAttempt =
      !reg.paymentId || String(reg.paymentId) === String(payment._id);
    const eventId = reg.event?._id || reg.event;

    if (targetStatus === "authorized") {
      if (isCurrentAttempt) {
        reg.paymentId = payment._id;
        if (reg.paymentState !== "paid") {
          reg.paymentState = "pending";
        }
      }
      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "payment_authorized",
        status: reg.status,
        performedBy,
        note: `Payment ${effectivePaymentId || ""} authorized; awaiting capture${isCurrentAttempt ? "" : " (stale attempt)"}`,
        timestamp: new Date(),
      });
    } else if (targetStatus === "captured") {
      const capturedAt = snapshot?.capturedAt || normalizedEvent.occurredAt || new Date();
      payment.amountReceivedMinor = effectiveAmountMinor ?? payment.amountMinor;
      payment.capturedAt = payment.capturedAt || capturedAt;
      payment.reconciliationReasonSafe = null;
      payment.failureCode = null;
      payment.failureMessageSafe = null;
      if (normalizedEvent.disputeResolved) {
        // Explicit dispute resolution (won/closed) clears the open dispute so
        // reconciliation may restore the captured state.
        payment.disputeId = null;
      }

      reg.paymentId = payment._id;
      reg.paymentState = "paid";
      reg.paidAt = reg.paidAt || payment.capturedAt;
      reg.amount = fromMinorUnits(payment.amountMinor);
      let autoApprovalEvent = null;
      let capacityException = false;
      if (
        ["pending", "needs_correction"].includes(reg.status) &&
        !reg.suspicionFlags?.isSuspicious
      ) {
        autoApprovalEvent = await approveRegistrationAtomically(reg, session);
        if (!autoApprovalEvent) {
          // Money was captured but no seat could be reserved. Never leave this
          // silent: surface it to the organizer for seat release or refund.
          capacityException = true;
          reg.status = "needs_correction";
          reg.correctionNote =
            "Payment was captured, but the event filled up during checkout. The organizer must release a seat or issue a refund.";
          emitPaymentAlert("CAPTURED_WITHOUT_CAPACITY", {
            correlationId,
            source,
            paymentId: String(payment._id),
            registrationId: String(reg._id),
            clubId: String(payment.clubId),
            eventId: String(payment.eventId),
          });
        }
      }

      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "payment_captured",
        status: reg.status,
        performedBy,
        note: capacityException
          ? `Payment captured (${effectivePaymentId || payment.providerOrderId}), but capacity was filled during checkout; organizer follow-up is required`
          : `Verified payment captured (${effectivePaymentId || payment.providerOrderId}) for ₹${fromMinorUnits(payment.amountMinor)}`,
        timestamp: new Date(),
      });

      emailEffect = {
        emailType: "captured",
        registration: reg.toObject(),
        payment: payment.toObject(),
        providerEventId: webhookEventId || null,
        autoApprovalEvent: autoApprovalEvent?.toObject?.() || autoApprovalEvent,
      };
    } else if (targetStatus === "failed") {
      payment.failureCode = normalizedEvent.failureCode || snapshot?.failureCode || "PAYMENT_FAILED";
      payment.failureMessageSafe = sanitizeFailureMessage(
        normalizedEvent.failureMessageSafe || snapshot?.failureMessageSafe,
        "Payment failed at gateway",
      );

      if (reg.paymentState !== "paid" && isCurrentAttempt) {
        reg.paymentId = payment._id;
        reg.paymentState = "failed";
      }

      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "payment_failed",
        status: reg.status,
        performedBy,
        note: payment.failureMessageSafe,
        timestamp: new Date(),
      });
    } else if (targetStatus === "refunded" || targetStatus === "partially_refunded") {
      const previousRefundedMinor = payment.refundAmountMinor || 0;
      const nextRefundedMinor =
        refundTotals?.totalRefundedMinor ??
        Math.max(
          previousRefundedMinor,
          normalizedEvent.refundAmountMinor || payment.amountMinor,
        );
      if (
        normalizedEvent.refundId &&
        !payment.refundIds.includes(normalizedEvent.refundId)
      ) {
        payment.refundIds.push(normalizedEvent.refundId);
      }
      settleMatchingRefundAttempt(payment, {
        refundId: normalizedEvent.refundId || null,
        attemptId: refundAttemptId,
        refundDeltaMinor:
          normalizedEvent.refundDeltaMinor ?? normalizedEvent.refundAmountMinor,
        newlyRefundedMinor: Math.max(0, nextRefundedMinor - previousRefundedMinor),
      });
      payment.refundAmountMinor = nextRefundedMinor;
      payment.refundedAt = payment.refundedAt || new Date();

      if (isCurrentAttempt) {
        reg.paymentId = payment._id;
        reg.paymentState = deriveRegistrationPaymentState(targetStatus);
      }

      const wasApproved = reg.status === "approved";
      const wasWaitlisted = reg.status === "waitlisted";
      const wasHeld = Boolean(reg.seatReservedAt) && !wasApproved;
      let promotedRegistrations = [];

      if (
        isCurrentAttempt &&
        refundTotals?.isFullRefund &&
        !["cancelled", "rejected"].includes(reg.status)
      ) {
        if (wasWaitlisted && eventId) {
          await registrationRepository.decrementEventWaitlist(eventId, session);
        }
        reg.seatReservedAt = null;
        reg.status = "cancelled";
        reg.cancelledAt = new Date();
        reg.cancellationReason = "Payment refunded";

        if ((wasApproved || wasHeld) && eventId) {
          await registrationRepository.releaseEventCapacity(eventId, session);
          promotedRegistrations =
            await registrationReviewService.promoteWaitlistSlots(eventId, {
              maxPromotions: 1,
              session,
              performedBy: "PAYMENT_REFUND",
            });
        }
      }

      if (!Array.isArray(reg.history)) reg.history = [];
      if (promotedRegistrations.length > 0) {
        reg.history.push({
          action: "cancelled",
          status: "cancelled",
          performedBy,
          note: "Registration cancelled after full payment refund",
          timestamp: new Date(),
        });
      }
      reg.history.push({
        action:
          targetStatus === "refunded"
            ? "payment_refunded"
            : "payment_partially_refunded",
        status: reg.status,
        performedBy,
        note: `Payment ${targetStatus.replace(/_/g, " ")} (${normalizedEvent.refundId || effectivePaymentId || ""})${isCurrentAttempt ? "" : " (stale attempt)"}`,
        timestamp: new Date(),
      });

      emailEffect = {
        emailType: "refunded",
        registration: reg.toObject(),
        payment: payment.toObject(),
        reason: normalizedEvent.note || "Refund processed",
        providerEventId: webhookEventId || null,
        refundId: normalizedEvent.refundId || null,
        promotedRegistrations,
      };
    } else if (targetStatus === "disputed") {
      payment.disputeId = normalizedEvent.disputeId || payment.disputeId;
      payment.disputeReasonSafe =
        normalizedEvent.disputeReasonSafe ||
        payment.disputeReasonSafe ||
        "Payment disputed";
      if (isCurrentAttempt) {
        reg.paymentId = payment._id;
        reg.paymentState = "disputed";
      }

      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "payment_disputed",
        status: reg.status,
        performedBy,
        note: payment.disputeReasonSafe,
        timestamp: new Date(),
      });

      emailEffect = {
        emailType: "disputed",
        registration: reg.toObject(),
        payment: payment.toObject(),
        reason: payment.disputeReasonSafe,
        providerEventId: webhookEventId || null,
        disputeId: payment.disputeId || normalizedEvent.disputeId || null,
      };
    } else if (targetStatus === "reconciliation_required") {
      if (
        isCurrentAttempt &&
        !["paid", "refunded", "disputed"].includes(reg.paymentState)
      ) {
        reg.paymentState = "manual_review";
      }
      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "payment_reconciliation_required",
        status: reg.status,
        performedBy,
        note:
          normalizedEvent.disputeReasonSafe ||
          payment.reconciliationReasonSafe ||
          "Manual reconciliation required",
        timestamp: new Date(),
      });
    }

    payment.auditHistory.push({
      action: eventType,
      fromStatus: previousStatus,
      toStatus: payment.status,
      performedBy,
      source,
      note: `Transitioned ${previousStatus} -> ${payment.status}`,
      correlationId,
      providerEventId: webhookEventId,
      timestamp: new Date(),
    });

    await payment.save({ session });
    await reg.save({ session });

    if (!emailEffect) {
      emailEffect = {
        emailType: null,
        registration: reg.toObject(),
        payment: payment.toObject(),
      };
    }

    logPaymentEvent("info", "payment_transition_applied", {
      correlationId,
      source,
      paymentId: String(payment._id),
      registrationId: String(reg._id),
      clubId: String(payment.clubId),
      fromStatus: previousStatus,
      toStatus: payment.status,
      paymentState: reg.paymentState,
    });

    return {
      outcome: "processed",
      previousStatus,
      newStatus: payment.status,
      payment,
      registration: reg,
      emailEffect,
    };
  },

  async refundPayment({
    paymentId,
    amountMinor = null,
    reason = "",
    auth,
    correlationId = generateCorrelationId("ref"),
  }) {
    const trimmedReason = typeof reason === "string" ? reason.trim() : "";
    if (!trimmedReason) {
      throw new BadRequestError("An audit reason is required to issue a refund");
    }

    if (!mongoose.Types.ObjectId.isValid(String(paymentId || ""))) {
      throw new NotFoundError("Payment not found");
    }

    const existing = await Payment.findById(paymentId);
    if (!existing) {
      throw new NotFoundError("Payment not found");
    }

    if (auth?.role !== "platform_admin" && String(existing.clubId) !== String(auth?.clubId)) {
      throw new ForbiddenError("You cannot refund payments for another club");
    }

    if (!["captured", "partially_refunded"].includes(existing.status)) {
      throw new ConflictError(
        `Cannot refund payment in '${existing.status}' status`,
      );
    }

    if (!existing.providerPaymentId) {
      throw new ConflictError("Missing provider payment ID for refund");
    }

    const localRemainingRefundable = Math.max(
      0,
      existing.amountMinor -
        (existing.refundAmountMinor || 0) -
        (existing.reservedRefundAmountMinor || 0),
    );
    const requestedAmountMinor =
      amountMinor !== null && amountMinor !== undefined
        ? Number(amountMinor)
        : null;

    if (
      requestedAmountMinor !== null &&
      (!Number.isInteger(requestedAmountMinor) || requestedAmountMinor <= 0)
    ) {
      throw new BadRequestError(
        `Invalid refund amount; remaining refundable amount is ${localRemainingRefundable} minor units`,
      );
    }

    if (requestedAmountMinor === null && localRemainingRefundable <= 0) {
      if ((existing.reservedRefundAmountMinor || 0) > 0) {
        throw new ConflictError(
          `Insufficient remaining refundable balance while another refund is in progress (available: ${localRemainingRefundable} minor units)`,
          {
            code: "REFUND_INSUFFICIENT_BALANCE",
            remainingRefundableMinor: localRemainingRefundable,
            reservedRefundAmountMinor: existing.reservedRefundAmountMinor || 0,
          },
        );
      }
      throw new BadRequestError(
        `Invalid refund amount; remaining refundable amount is ${localRemainingRefundable} minor units`,
      );
    }

    if (requestedAmountMinor !== null && requestedAmountMinor > localRemainingRefundable) {
      if ((existing.reservedRefundAmountMinor || 0) > 0) {
        throw new ConflictError(
          `Insufficient remaining refundable balance while another refund is in progress (available: ${localRemainingRefundable} minor units)`,
          {
            code: "REFUND_INSUFFICIENT_BALANCE",
            remainingRefundableMinor: localRemainingRefundable,
            reservedRefundAmountMinor: existing.reservedRefundAmountMinor || 0,
          },
        );
      }
      throw new BadRequestError(
        `Invalid refund amount; remaining refundable amount is ${localRemainingRefundable} minor units`,
      );
    }

    const provider = getPaymentProvider(existing.provider);
    const actor = getReviewerCode(auth);

    // Never refund a provider payment ID that no longer matches the
    // authoritative gateway record (e.g. a different payment captured later
    // on the same order).
    let authoritativeSnapshot = null;
    if (typeof provider.fetchPayment === "function") {
      authoritativeSnapshot = await provider.fetchPayment(existing.providerPaymentId);
      const authoritativePaymentId = authoritativeSnapshot?.providerPaymentId;
      if (
        authoritativePaymentId &&
        String(authoritativePaymentId) !== String(existing.providerPaymentId)
      ) {
        throw new ConflictError(
          "Provider payment ID no longer matches the stored payment; reconcile before refunding",
          {
            code: "PAYMENT_ID_MISMATCH",
            storedPaymentId: existing.providerPaymentId,
            providerPaymentId: authoritativePaymentId,
          },
        );
      }
    }

    // Reconcile any unsynced provider-side refunds into fresh persisted state
    // BEFORE reserving or calling provider.refund so subsequent delta math
    // starts from the authoritative refunded total (and full provider refunds
    // transition the payment/registration immediately).
    let currentPayment = existing;
    const providerRefundedMinor =
      getPositiveMinorAmount(authoritativeSnapshot?.amountRefundedMinor) ?? 0;
    const providerHasUnsyncedRefund =
      providerRefundedMinor > (existing.refundAmountMinor || 0) ||
      (authoritativeSnapshot?.status === "refunded" &&
        existing.status !== "refunded") ||
      (authoritativeSnapshot?.status === "partially_refunded" &&
        existing.status === "captured");

    if (providerHasUnsyncedRefund) {
      const preReconcileEffects = [];
      const authoritativeCumulativeForSync =
        getPositiveMinorAmount(authoritativeSnapshot?.amountRefundedMinor) ??
        (authoritativeSnapshot?.status === "refunded"
          ? existing.amountMinor
          : null);
      const targetSyncStatus =
        authoritativeSnapshot?.status === "refunded" ||
        (authoritativeCumulativeForSync !== null &&
          authoritativeCumulativeForSync >= existing.amountMinor)
          ? "refunded"
          : "partially_refunded";

      let providerRefunds = null;
      if (typeof provider.fetchPaymentRefunds === "function") {
        try {
          const fetched = await provider.fetchPaymentRefunds(
            existing.providerPaymentId,
          );
          if (Array.isArray(fetched)) {
            providerRefunds = fetched;
          }
        } catch (refundLookupErr) {
          logPaymentEvent("warn", "pre_refund_reconcile_lookup_failed", {
            correlationId,
            paymentId: String(existing._id),
            error: sanitizeFailureMessage(refundLookupErr?.message),
          });
        }
      }

      if (Array.isArray(providerRefunds) && providerRefunds.length > 0) {
        const processedRefunds = providerRefunds.filter((ref) =>
          ["processed", "completed"].includes(
            String(ref?.status || "").toLowerCase(),
          ),
        );
        for (const ref of processedRefunds) {
          const syncRes = await withTransaction(async (session) => {
            return this.applyProviderEventToPayment({
              provider,
              normalizedEvent: {
                eventType: "pre_refund.reconcile.refund",
                provider: existing.provider,
                providerOrderId:
                  authoritativeSnapshot?.providerOrderId ||
                  existing.providerOrderId,
                providerPaymentId:
                  ref.providerPaymentId || existing.providerPaymentId,
                refundId: ref.refundId || null,
                refundAttemptId:
                  sanitizeRefundAttemptId(ref.notes?.attemptId) || null,
                providerStatus: ref.status || "processed",
                targetStatus: targetSyncStatus,
                amountMinor: existing.amountMinor,
                refundAmountMinor:
                  authoritativeCumulativeForSync ?? ref.amountMinor,
                refundDeltaMinor: ref.amountMinor,
                refundCumulativeMinor: authoritativeCumulativeForSync,
                currency: ref.currency || existing.currency,
                notes: ref.notes || {},
                occurredAt: ref.occurredAt || new Date(),
                requiresAuthoritativeFetch: false,
              },
              authoritativeSnapshot,
              source: "pre_refund_reconciliation",
              performedBy: actor,
              correlationId,
              session,
            });
          });
          if (syncRes?.payment) {
            currentPayment = syncRes.payment;
          }
          if (syncRes?.emailEffect?.emailType) {
            preReconcileEffects.push(syncRes.emailEffect);
          }
        }
      }

      const syncedRefundedMinor = currentPayment?.refundAmountMinor || 0;
      const needsSnapshotSync =
        (authoritativeCumulativeForSync !== null &&
          authoritativeCumulativeForSync > syncedRefundedMinor) ||
        (targetSyncStatus === "refunded" &&
          currentPayment?.status !== "refunded");

      if (needsSnapshotSync) {
        const snapshotSyncRes = await withTransaction(async (session) => {
          return this.applyProviderEventToPayment({
            provider,
            normalizedEvent: {
              eventType: `pre_refund.reconcile.${targetSyncStatus}`,
              provider: existing.provider,
              providerOrderId:
                authoritativeSnapshot?.providerOrderId ||
                existing.providerOrderId,
              providerPaymentId: existing.providerPaymentId,
              providerStatus:
                authoritativeSnapshot?.providerStatus || targetSyncStatus,
              targetStatus: targetSyncStatus,
              amountMinor: existing.amountMinor,
              refundAmountMinor:
                authoritativeCumulativeForSync ?? existing.amountMinor,
              refundCumulativeMinor: authoritativeCumulativeForSync,
              currency: existing.currency,
              notes: authoritativeSnapshot?.notes || {},
              occurredAt: new Date(),
              requiresAuthoritativeFetch: false,
            },
            authoritativeSnapshot,
            source: "pre_refund_reconciliation",
            performedBy: actor,
            correlationId,
            session,
          });
        });
        if (snapshotSyncRes?.payment) {
          currentPayment = snapshotSyncRes.payment;
        }
        if (snapshotSyncRes?.emailEffect?.emailType) {
          preReconcileEffects.push(snapshotSyncRes.emailEffect);
        }
      }

      for (const effect of preReconcileEffects) {
        await dispatchPostCommitPaymentEffects(effect);
      }

      const refreshedPayment = await Payment.findById(existing._id);
      if (!refreshedPayment) {
        throw new NotFoundError("Payment not found");
      }
      currentPayment = refreshedPayment;
    }

    if (!["captured", "partially_refunded"].includes(currentPayment.status)) {
      throw new ConflictError(
        `Cannot refund payment in '${currentPayment.status}' status`,
        {
          code: "REFUND_INSUFFICIENT_BALANCE",
          remainingRefundableMinor: 0,
          providerRefundedMinor,
        },
      );
    }

    const effectiveRemaining = Math.max(
      0,
      currentPayment.amountMinor -
        (currentPayment.refundAmountMinor || 0) -
        (currentPayment.reservedRefundAmountMinor || 0),
    );
    const refundMinor =
      requestedAmountMinor !== null ? requestedAmountMinor : effectiveRemaining;

    if (!Number.isInteger(refundMinor) || refundMinor <= 0 || refundMinor > effectiveRemaining) {
      throw new ConflictError(
        `Refund exceeds the remaining refundable balance on the payment gateway (available: ${effectiveRemaining} minor units)`,
        {
          code: "REFUND_INSUFFICIENT_BALANCE",
          remainingRefundableMinor: effectiveRemaining,
          reservedRefundAmountMinor: currentPayment.reservedRefundAmountMinor || 0,
          providerRefundedMinor: Math.max(
            providerRefundedMinor,
            currentPayment.refundAmountMinor || 0,
          ),
        },
      );
    }

    // Atomically reserve the requested refund amount so overlapping requests
    // cannot reserve more than the remaining refundable balance.
    const attemptId = `refatt_${crypto.randomUUID()}`;
    const reserveNow = new Date();
    const reserved = await Payment.findOneAndUpdate(
      {
        _id: currentPayment._id,
        status: { $in: ["captured", "partially_refunded"] },
        providerPaymentId: currentPayment.providerPaymentId,
        $expr: {
          $lte: [
            {
              $add: [
                { $ifNull: ["$refundAmountMinor", 0] },
                { $ifNull: ["$reservedRefundAmountMinor", 0] },
                refundMinor,
              ],
            },
            "$amountMinor",
          ],
        },
      },
      {
        $inc: { reservedRefundAmountMinor: refundMinor },
        $push: {
          refundAttempts: {
            attemptId,
            amountMinor: refundMinor,
            status: "reserved",
            providerRefundId: null,
            reason: trimmedReason,
            performedBy: actor,
            correlationId,
            failureMessageSafe: null,
            createdAt: reserveNow,
            updatedAt: reserveNow,
          },
          auditHistory: {
            action: "refund_reserved",
            fromStatus: currentPayment.status,
            toStatus: currentPayment.status,
            performedBy: actor,
            source: "admin_refund",
            note: `Reserved ${refundMinor} minor units for refund attempt ${attemptId}`,
            correlationId,
            metadata: { attemptId, amountMinor: refundMinor },
            timestamp: reserveNow,
          },
        },
      },
      { returnDocument: "after" },
    );

    if (!reserved) {
      const latest = await Payment.findById(existing._id).lean();
      if (!latest) {
        throw new NotFoundError("Payment not found");
      }
      if (!["captured", "partially_refunded"].includes(latest.status)) {
        throw new ConflictError(`Cannot refund payment in '${latest.status}' status`);
      }
      const latestRemaining = Math.max(
        0,
        latest.amountMinor -
          (latest.refundAmountMinor || 0) -
          (latest.reservedRefundAmountMinor || 0),
      );
      if ((latest.reservedRefundAmountMinor || 0) > 0) {
        throw new ConflictError(
          `Insufficient remaining refundable balance while another refund is in progress (available: ${latestRemaining} minor units)`,
          {
            code: "REFUND_INSUFFICIENT_BALANCE",
            remainingRefundableMinor: latestRemaining,
            reservedRefundAmountMinor: latest.reservedRefundAmountMinor || 0,
          },
        );
      }
      throw new BadRequestError(
        `Invalid refund amount; remaining refundable amount is ${latestRemaining} minor units`,
      );
    }

    let providerRefund;
    try {
      providerRefund = await provider.refund({
        providerPaymentId: reserved.providerPaymentId,
        amountMinor: refundMinor,
        notes: {
          reason: trimmedReason,
          performedBy: actor,
          attemptId,
        },
      });
    } catch (providerErr) {
      const safeError = sanitizeFailureMessage(
        providerErr?.message,
        "Payment gateway rejected refund request",
      );
      if (isDefiniteRefundRejection(providerErr)) {
        await releaseRefundReservation({
          paymentId: reserved._id,
          attemptId,
          amountMinor: refundMinor,
          performedBy: actor,
          correlationId,
          failureMessageSafe: safeError,
        });
        throw providerErr;
      }

      // Uncertain outcome (network timeout, connection error, 5xx, 408/425, or
      // unclassified error): keep the balance reserved until reconciliation or
      // a webhook confirms whether the provider accepted the refund.
      await markRefundAttemptForReconciliation({
        paymentId: reserved._id,
        attemptId,
        performedBy: actor,
        correlationId,
        failureMessageSafe: safeError,
      }).catch((reconciliationErr) => {
        emitPaymentAlert("REFUND_ATTEMPT_RECONCILIATION_MARK_FAILED", {
          correlationId,
          paymentId: String(reserved._id),
          registrationId: String(reserved.registrationId),
          clubId: String(reserved.clubId),
          attemptId,
          error: sanitizeFailureMessage(reconciliationErr?.message),
        });
      });

      emitPaymentAlert("REFUND_OUTCOME_UNCERTAIN", {
        correlationId,
        paymentId: String(reserved._id),
        registrationId: String(reserved.registrationId),
        clubId: String(reserved.clubId),
        attemptId,
        amountMinor: refundMinor,
        causeCode: providerErr?.code || null,
        providerStatusCode: providerErr?.details?.statusCode ?? null,
        error: safeError,
      });

      const responseStatus =
        providerErr instanceof AppError &&
        Number.isInteger(providerErr.statusCode) &&
        providerErr.statusCode >= 500
          ? providerErr.statusCode
          : 502;
      throw new AppError(
        "Refund request outcome is uncertain due to a gateway timeout or error; balance remains reserved pending reconciliation",
        responseStatus,
        "REFUND_OUTCOME_UNCERTAIN",
        {
          paymentId: String(reserved._id),
          attemptId,
          amountMinor: refundMinor,
          reconciliationRequired: true,
          reservedBalanceHeld: true,
          causeCode: providerErr?.code || null,
          providerStatusCode: providerErr?.details?.statusCode ?? null,
        },
      );
    }

    const acceptedAt = new Date();
    const acceptedAmountMinor =
      Number.isInteger(Number(providerRefund?.amountMinor)) &&
      Number(providerRefund.amountMinor) > 0
        ? Number(providerRefund.amountMinor)
        : refundMinor;
    const authoritativeRefundCumulativeMinor =
      getPositiveMinorAmount(providerRefund?.cumulativeRefundedMinor) ??
      getPositiveMinorAmount(providerRefund?.amountRefundedMinor);

    // Persist the accepted provider refund ID immediately so recovery/reconciliation
    // can settle this refund even if the local state update fails afterward.
    try {
      const acceptedUpdate = {
        $set: {
          "refundAttempts.$.status": "provider_accepted",
          "refundAttempts.$.providerRefundId": providerRefund.refundId || null,
          "refundAttempts.$.amountMinor": acceptedAmountMinor,
          "refundAttempts.$.updatedAt": acceptedAt,
        },
        $push: {
          auditHistory: {
            action: "refund_provider_accepted",
            fromStatus: reserved.status,
            toStatus: reserved.status,
            performedBy: actor,
            source: "provider_api",
            note: `Gateway accepted refund ${providerRefund.refundId || ""} (${acceptedAmountMinor} minor units) for attempt ${attemptId}`,
            correlationId,
            metadata: {
              attemptId,
              providerRefundId: providerRefund.refundId || null,
              amountMinor: acceptedAmountMinor,
            },
            timestamp: acceptedAt,
          },
        },
      };
      if (acceptedAmountMinor !== refundMinor) {
        acceptedUpdate.$inc = {
          reservedRefundAmountMinor: acceptedAmountMinor - refundMinor,
        };
      }
      await Payment.updateOne(
        {
          _id: reserved._id,
          refundAttempts: {
            $elemMatch: { attemptId, status: "reserved" },
          },
        },
        acceptedUpdate,
      );
    } catch (persistErr) {
      emitPaymentAlert("REFUND_ACCEPTED_LOCAL_PERSIST_FAILED", {
        correlationId,
        paymentId: String(reserved._id),
        registrationId: String(reserved.registrationId),
        clubId: String(reserved.clubId),
        attemptId,
        providerRefundId: providerRefund.refundId || null,
        amountMinor: acceptedAmountMinor,
        error: sanitizeFailureMessage(persistErr?.message),
      });
      throw new AppError(
        "Refund was accepted by the payment gateway, but saving the refund record failed; manual reconciliation is required",
        500,
        "REFUND_PERSISTENCE_FAILED",
        {
          paymentId: String(reserved._id),
          attemptId,
          providerRefundId: providerRefund.refundId || null,
          reconciliationRequired: true,
        },
      );
    }

    // Do NOT pass a stale cumulative total derived from pre-call state.
    // applyProviderEventToPayment reads fresh state inside the transaction and
    // only uses refundCumulativeMinor when the provider returned it authoritatively.
    let result;
    try {
      result = await withTransaction(async (session) => {
        return this.applyProviderEventToPayment({
          provider,
          normalizedEvent: {
            eventType: "admin.refund.created",
            provider: reserved.provider,
            providerOrderId: reserved.providerOrderId,
            providerPaymentId: reserved.providerPaymentId,
            refundId: providerRefund.refundId,
            refundAttemptId: attemptId,
            providerStatus: providerRefund.status,
            targetStatus: "partially_refunded",
            amountMinor: reserved.amountMinor,
            refundAmountMinor: acceptedAmountMinor,
            refundDeltaMinor: acceptedAmountMinor,
            refundCumulativeMinor: authoritativeRefundCumulativeMinor,
            currency: reserved.currency,
            note: trimmedReason,
            occurredAt: acceptedAt,
            requiresAuthoritativeFetch: false,
          },
          source: "admin_refund",
          performedBy: actor,
          correlationId,
          session,
        });
      });
    } catch (applyErr) {
      const safeError = sanitizeFailureMessage(
        applyErr?.message,
        "Local refund update failed after gateway acceptance",
      );
      await markRefundAttemptForReconciliation({
        paymentId: reserved._id,
        attemptId,
        providerRefundId: providerRefund.refundId || null,
        performedBy: actor,
        correlationId,
        failureMessageSafe: safeError,
      }).catch((reconciliationErr) => {
        emitPaymentAlert("REFUND_ATTEMPT_RECONCILIATION_MARK_FAILED", {
          correlationId,
          paymentId: String(reserved._id),
          registrationId: String(reserved.registrationId),
          clubId: String(reserved.clubId),
          attemptId,
          providerRefundId: providerRefund.refundId || null,
          error: sanitizeFailureMessage(reconciliationErr?.message),
        });
      });
      emitPaymentAlert("REFUND_ACCEPTED_LOCAL_UPDATE_FAILED", {
        correlationId,
        paymentId: String(reserved._id),
        registrationId: String(reserved.registrationId),
        clubId: String(reserved.clubId),
        attemptId,
        providerRefundId: providerRefund.refundId || null,
        amountMinor: acceptedAmountMinor,
        error: safeError,
      });
      throw new AppError(
        "Refund was accepted by the payment gateway, but updating the local payment state failed; manual reconciliation is required",
        500,
        "REFUND_PERSISTENCE_FAILED",
        {
          paymentId: String(reserved._id),
          attemptId,
          providerRefundId: providerRefund.refundId || null,
          reconciliationRequired: true,
        },
      );
    }

    const applied = ["processed", "already_refunded"].includes(result.outcome);
    if (!applied) {
      await markRefundAttemptForReconciliation({
        paymentId: reserved._id,
        attemptId,
        providerRefundId: providerRefund.refundId || null,
        performedBy: actor,
        correlationId,
        failureMessageSafe: `Local transition returned '${result.outcome}' after gateway acceptance`,
      }).catch((reconciliationErr) => {
        emitPaymentAlert("REFUND_ATTEMPT_RECONCILIATION_MARK_FAILED", {
          correlationId,
          paymentId: String(reserved._id),
          registrationId: String(reserved.registrationId),
          clubId: String(reserved.clubId),
          attemptId,
          providerRefundId: providerRefund.refundId || null,
          error: sanitizeFailureMessage(reconciliationErr?.message),
        });
      });
    }

    await dispatchPostCommitPaymentEffects(result.emailEffect);

    const persistedFullRefund = result.payment?.status === "refunded";
    return {
      ok: true,
      applied,
      reconciliationRequired: !applied,
      message: applied
        ? persistedFullRefund
          ? "Full refund processed successfully"
          : "Partial refund processed successfully"
        : "Refund accepted by the gateway but the local payment state was not updated; reconciliation is required",
      payment: buildSafeStatusResponse(result.registration, result.payment).payment,
      refundId: providerRefund.refundId,
    };
  },
};

export default paymentService;
