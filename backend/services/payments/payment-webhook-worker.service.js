import os from "node:os";
import crypto from "node:crypto";
import mongoose from "mongoose";
import WebhookEvent from "../../models/WebhookEvent.js";
import Payment from "../../models/Payment.js";
import { withTransaction } from "../../utils/transaction.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors.js";
import {
  dispatchPostCommitPaymentEffects,
  getPaymentProvider,
  paymentService,
} from "./payment.service.js";
import { sanitizeFailureMessage } from "./payment-state.js";
import {
  emitPaymentAlert,
  encryptRawWebhookPayload,
  generateCorrelationId,
  logPaymentEvent,
  redactWebhookPayload,
} from "./payment-logger.js";

const DEFAULT_LEASE_MS = 60_000;
const DEFAULT_BASE_RETRY_DELAY_MS = 5_000;
const DEFAULT_MAX_ATTEMPTS = 5;

function isPermanentWebhookError(err) {
  if (!err) return false;
  const permanentCodes = new Set([
    "INVALID_WEBHOOK_SIGNATURE",
    "MISSING_WEBHOOK_SIGNATURE",
    "STALE_WEBHOOK_TIMESTAMP",
    "VALIDATION_ERROR",
    "BAD_REQUEST",
    "UNSUPPORTED_PAYMENT_PROVIDER",
  ]);
  if (permanentCodes.has(err.code)) return true;
  if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500 && err.statusCode !== 429) {
    return true;
  }
  return false;
}

class MongoWebhookQueueWorker {
  constructor() {
    this.workerId = `worker_${os.hostname()}_${process.pid}_${crypto.randomBytes(3).toString("hex")}`;
    this.activePromises = new Set();
    this.scheduledTrigger = false;
    this.pollTimer = null;
  }

  enqueue(_webhookEventId) {
    if (this.scheduledTrigger) return;
    this.scheduledTrigger = true;
    setImmediate(() => {
      this.scheduledTrigger = false;
      const runPromise = this.processAvailable().finally(() => {
        this.activePromises.delete(runPromise);
      });
      this.activePromises.add(runPromise);
    });
  }

  async processAvailable({ maxBatch = 25 } = {}) {
    let processedCount = 0;
    for (let i = 0; i < maxBatch; i++) {
      const outcome = await this.processNextEvent();
      if (!outcome) break;
      processedCount++;
    }
    return processedCount;
  }

  async claimNextEvent({ leaseMs = DEFAULT_LEASE_MS } = {}) {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + leaseMs);

    return WebhookEvent.findOneAndUpdate(
      {
        $or: [
          {
            status: { $in: ["received", "failed"] },
            nextAttemptAt: { $lte: now },
          },
          {
            status: "processing",
            leaseExpiresAt: { $lte: now },
          },
        ],
      },
      {
        $set: {
          status: "processing",
          lockedAt: now,
          lockedBy: this.workerId,
          leaseExpiresAt,
        },
        $inc: { attempts: 1 },
      },
      {
        sort: { receivedAt: 1 },
        returnDocument: "after",
      },
    );
  }

  async processNextEvent({ leaseMs = DEFAULT_LEASE_MS, baseRetryDelayMs = DEFAULT_BASE_RETRY_DELAY_MS } = {}) {
    const claimed = await this.claimNextEvent({ leaseMs });
    if (!claimed) return null;

    const correlationId = claimed.correlationId || generateCorrelationId("whk");

    try {
      if (!claimed.signatureVerified) {
        throw new AppError(
          "Webhook event failed signature verification",
          400,
          "INVALID_WEBHOOK_SIGNATURE",
        );
      }

      const provider = getPaymentProvider(claimed.provider);
      const redacted = claimed.payloadRedacted || {};

      // Reconstruct provider event structure from stored redacted payload
      const syntheticPayload = {
        event: claimed.eventType,
        created_at: redacted.created_at || Math.floor(claimed.receivedAt.getTime() / 1000),
        payload: {
          ...(redacted.payment ? { payment: { entity: redacted.payment } } : {}),
          ...(redacted.order ? { order: { entity: redacted.order } } : {}),
          ...(redacted.refund ? { refund: { entity: redacted.refund } } : {}),
          ...(redacted.dispute ? { dispute: { entity: redacted.dispute } } : {}),
        },
      };

      const normalizedEvents = provider.normalizeEvent({
        provider: claimed.provider,
        providerEventId: claimed.providerEventId,
        eventType: claimed.eventType,
        payload: syntheticPayload,
      });

      if (!normalizedEvents || normalizedEvents.length === 0) {
        await WebhookEvent.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: "ignored",
              processedAt: new Date(),
              lockedAt: null,
              lockedBy: null,
              leaseExpiresAt: null,
              lastErrorSafe: "No actionable entities in webhook payload",
            },
          },
        );
        return { eventId: claimed.providerEventId, status: "ignored" };
      }

      const postCommitEffects = [];
      let linkedPaymentId = null;
      let linkedRegistrationId = null;
      let linkedClubId = null;
      let finalStatus = "processed";

      await withTransaction(async (session) => {
        for (const normEvt of normalizedEvents) {
          const outcome = await paymentService.applyProviderEventToPayment({
            provider,
            normalizedEvent: normEvt,
            webhookEventId: claimed.providerEventId,
            source: "webhook",
            performedBy: "webhook_worker",
            correlationId,
            session,
          });

          if (outcome.payment) {
            linkedPaymentId = outcome.payment._id;
            linkedClubId = outcome.payment.clubId;
          }
          if (outcome.registration) {
            linkedRegistrationId = outcome.registration._id;
          }
          if (outcome.outcome === "ignored") {
            finalStatus = "ignored";
          }
          if (outcome.emailEffect) {
            postCommitEffects.push(outcome.emailEffect);
          }
        }
      });

      await WebhookEvent.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: finalStatus,
            processedAt: new Date(),
            lockedAt: null,
            lockedBy: null,
            leaseExpiresAt: null,
            lastErrorSafe: null,
            paymentId: linkedPaymentId,
            registrationId: linkedRegistrationId,
            clubId: linkedClubId,
          },
        },
      );

      // Dispatch emails and SSE status updates ONLY after transaction commit
      for (const effect of postCommitEffects) {
        await dispatchPostCommitPaymentEffects(effect);
      }

      logPaymentEvent("info", "webhook_event_processed", {
        correlationId,
        providerEventId: claimed.providerEventId,
        eventType: claimed.eventType,
        status: finalStatus,
        attempts: claimed.attempts,
      });

      return { eventId: claimed.providerEventId, status: finalStatus };
    } catch (err) {
      const safeError = sanitizeFailureMessage(err?.message, "Webhook processing failed");
      const permanent = isPermanentWebhookError(err);
      const exhausted = claimed.attempts >= (claimed.maxAttempts || DEFAULT_MAX_ATTEMPTS);

      if (permanent || exhausted) {
        await WebhookEvent.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: "dead_letter",
              lastErrorSafe: safeError,
              lockedAt: null,
              lockedBy: null,
              leaseExpiresAt: null,
            },
          },
        );

        emitPaymentAlert("WEBHOOK_DEAD_LETTER", {
          correlationId,
          provider: claimed.provider,
          providerEventId: claimed.providerEventId,
          eventType: claimed.eventType,
          attempts: claimed.attempts,
          permanent,
          error: safeError,
        });

        return { eventId: claimed.providerEventId, status: "dead_letter" };
      }

      const backoffMs = baseRetryDelayMs * Math.pow(2, Math.max(0, claimed.attempts - 1));
      const nextAttemptAt = new Date(Date.now() + backoffMs);

      await WebhookEvent.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: "failed",
            nextAttemptAt,
            lastErrorSafe: safeError,
            lockedAt: null,
            lockedBy: null,
            leaseExpiresAt: null,
          },
        },
      );

      logPaymentEvent("warn", "webhook_event_retry_scheduled", {
        correlationId,
        providerEventId: claimed.providerEventId,
        attempts: claimed.attempts,
        nextAttemptAt: nextAttemptAt.toISOString(),
        error: safeError,
      });

      return { eventId: claimed.providerEventId, status: "failed" };
    }
  }

  async drain() {
    while (this.activePromises.size > 0) {
      await Promise.all([...this.activePromises]);
    }
    await this.processAvailable({ maxBatch: 100 });
  }

  startPolling(intervalMs = 15_000) {
    if (this.pollTimer || process.env.NODE_ENV === "test") return;
    this.pollTimer = setInterval(() => {
      this.processAvailable().catch(() => {});
    }, intervalMs);
    if (typeof this.pollTimer.unref === "function") {
      this.pollTimer.unref();
    }
  }

  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

export const webhookWorker = new MongoWebhookQueueWorker();

/**
 * Requeues a dead-lettered webhook event after an operator has reviewed it.
 * Resets the lease/attempt state so the worker can claim it again.
 */
export async function replayDeadLetterWebhook({ id, auth = null }) {
  if (!mongoose.Types.ObjectId.isValid(String(id || ""))) {
    throw new NotFoundError("Webhook event not found");
  }
  const event = await WebhookEvent.findById(id);
  if (!event) {
    throw new NotFoundError("Webhook event not found");
  }

  if (auth && auth.role !== "platform_admin") {
    if (
      !auth.clubId ||
      !event.clubId ||
      String(event.clubId) !== String(auth.clubId)
    ) {
      throw new ForbiddenError("You cannot replay webhooks for another club");
    }
  }

  if (event.status !== "dead_letter") {
    throw new ConflictError(
      `Only dead-lettered webhook events can be replayed (current: ${event.status})`,
    );
  }

  event.status = "received";
  event.attempts = 0;
  event.nextAttemptAt = new Date();
  event.lastErrorSafe = null;
  event.lockedAt = null;
  event.lockedBy = null;
  event.leaseExpiresAt = null;
  await event.save();

  webhookWorker.enqueue(event._id);

  return { ok: true, id: String(event._id), status: event.status };
}

export async function ingestWebhook({
  providerName = "razorpay",
  rawBodyBuffer,
  headers,
  correlationId = generateCorrelationId("whk"),
  enqueueAsync = true,
}) {
  const provider = getPaymentProvider(providerName);

  let verified;
  try {
    verified = provider.verifyWebhook(rawBodyBuffer, headers);
  } catch (err) {
    if (
      err?.code === "INVALID_WEBHOOK_SIGNATURE" ||
      err?.code === "MISSING_WEBHOOK_SIGNATURE"
    ) {
      emitPaymentAlert("WEBHOOK_SIGNATURE_FAILURE", {
        correlationId,
        provider: providerName,
        code: err.code,
      });
    }
    throw err;
  }

  const redacted = redactWebhookPayload(verified.payload);
  const encryptedRaw = encryptRawWebhookPayload(rawBodyBuffer);

  // Best-effort lookup to tag WebhookEvent with payment/registration/club metadata if already known
  const orderId = redacted?.payment?.order_id || redacted?.order?.id || null;
  const paymentIdStr =
    redacted?.payment?.id || redacted?.refund?.payment_id || redacted?.dispute?.payment_id || null;

  let linkedPayment = null;
  if (orderId) {
    linkedPayment = await Payment.findOne({
      provider: providerName,
      providerOrderId: orderId,
    })
      .select("_id registrationId clubId")
      .lean();
  } else if (paymentIdStr) {
    linkedPayment = await Payment.findOne({
      provider: providerName,
      providerPaymentId: paymentIdStr,
    })
      .select("_id registrationId clubId")
      .lean();
  }

  try {
    const doc = await WebhookEvent.create({
      provider: providerName,
      providerEventId: verified.providerEventId,
      eventType: verified.eventType,
      signatureVerified: true,
      receivedAt: new Date(),
      payloadHash: verified.payloadHash,
      payloadRedacted: redacted,
      rawPayloadEncrypted: encryptedRaw,
      status: "received",
      attempts: 0,
      maxAttempts: Number(process.env.PAYMENT_WEBHOOK_MAX_ATTEMPTS || DEFAULT_MAX_ATTEMPTS),
      nextAttemptAt: new Date(),
      correlationId,
      paymentId: linkedPayment?._id || null,
      registrationId: linkedPayment?.registrationId || null,
      clubId: linkedPayment?.clubId || null,
    });

    if (enqueueAsync) {
      webhookWorker.enqueue(doc._id);
    }

    logPaymentEvent("info", "webhook_event_ingested", {
      correlationId,
      provider: providerName,
      providerEventId: verified.providerEventId,
      eventType: verified.eventType,
    });

    return {
      ok: true,
      duplicate: false,
      eventId: verified.providerEventId,
      webhookEventId: String(doc._id),
    };
  } catch (err) {
    if (err?.code === 11000) {
      logPaymentEvent("info", "webhook_event_duplicate_ignored", {
        correlationId,
        provider: providerName,
        providerEventId: verified.providerEventId,
      });
      return {
        ok: true,
        duplicate: true,
        eventId: verified.providerEventId,
      };
    }
    throw err;
  }
}

export default {
  webhookWorker,
  ingestWebhook,
  replayDeadLetterWebhook,
};
