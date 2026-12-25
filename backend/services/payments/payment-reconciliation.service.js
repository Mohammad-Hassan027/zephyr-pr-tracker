import mongoose from "mongoose";
import Payment from "../../models/Payment.js";
import Registration from "../../models/Registration.js";
import WebhookEvent from "../../models/WebhookEvent.js";
import { withTransaction } from "../../utils/transaction.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../../utils/errors.js";
import { getReviewerCode } from "../../policies/registration.policy.js";
import { parsePagination } from "../../validators/registration.validators.js";
import {
  dispatchPostCommitPaymentEffects,
  getPaymentProvider,
  paymentService,
} from "./payment.service.js";
import { fromMinorUnits, sanitizeFailureMessage } from "./payment-state.js";
import {
  emitPaymentAlert,
  generateCorrelationId,
  logPaymentEvent,
} from "./payment-logger.js";

const DEFAULT_RECONCILIATION_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_BACKLOG_ALERT_THRESHOLD = 25;

let reconciliationTimer = null;

function selectAuthoritativeOrderPayment(orderPayments = [], preferredPaymentId = null) {
  if (!Array.isArray(orderPayments) || orderPayments.length === 0) {
    return null;
  }
  const settledStatuses = ["captured", "partially_refunded", "refunded", "disputed"];
  if (preferredPaymentId) {
    const matched = orderPayments.find(
      (p) => p.providerPaymentId === preferredPaymentId,
    );
    // Only honor the stored ID when it reflects a settled payment; a failed or
    // abandoned attempt must not hide a captured payment on the same order.
    if (matched && settledStatuses.includes(matched.status)) return matched;
  }

  const priority = [
    "refunded",
    "partially_refunded",
    "captured",
    "disputed",
    "authorized",
    "failed",
    "checkout_started",
  ];
  for (const status of priority) {
    const found = orderPayments.find((p) => p.status === status);
    if (found) return found;
  }
  return orderPayments[0];
}

export const paymentReconciliationService = {
  async reconcilePayment({
    paymentId,
    auth = null,
    reason = "Scheduled reconciliation check",
    source = "reconciliation",
    correlationId = generateCorrelationId("rec"),
  }) {
    if (!mongoose.Types.ObjectId.isValid(String(paymentId || ""))) {
      throw new NotFoundError("Payment not found");
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) {
      throw new NotFoundError("Payment not found");
    }

    if (auth) {
      const trimmedReason = typeof reason === "string" ? reason.trim() : "";
      if (!trimmedReason) {
        throw new BadRequestError("An audit reason is required for manual reconciliation");
      }
      if (
        auth.role !== "platform_admin" &&
        String(payment.clubId) !== String(auth.clubId)
      ) {
        throw new ForbiddenError("You cannot reconcile payments for another club");
      }
    }

    if (!payment.providerOrderId && !payment.providerPaymentId) {
      payment.lastProviderSyncAt = new Date();
      payment.auditHistory.push({
        action: "reconciliation_skipped_no_provider_id",
        fromStatus: payment.status,
        toStatus: payment.status,
        performedBy: auth ? getReviewerCode(auth) : "reconciliation_job",
        source,
        note: "No provider order or payment ID available to sync",
        correlationId,
        timestamp: new Date(),
      });
      await payment.save();
      return { ok: true, outcome: "skipped_no_provider_id", payment };
    }

    const provider = getPaymentProvider(payment.provider);

    let orderSnapshot = null;
    let paymentSnapshot = null;

    if (payment.providerPaymentId) {
      paymentSnapshot = await provider.fetchPayment(payment.providerPaymentId);
    }

    if (payment.providerOrderId) {
      orderSnapshot = await provider.fetchOrder(payment.providerOrderId);
      const storedSnapshotStatus = paymentSnapshot?.status;
      const hasSettledSnapshot = [
        "captured",
        "refunded",
        "partially_refunded",
        "disputed",
      ].includes(storedSnapshotStatus);
      // The stored payment ID may point at a failed attempt while another
      // payment on the same order was captured. Trust the order payments in
      // that case instead of ignoring the capture.
      if (
        !hasSettledSnapshot &&
        typeof provider.fetchOrderPayments === "function"
      ) {
        const orderPayments = await provider.fetchOrderPayments(
          payment.providerOrderId,
        );
        const authoritative = selectAuthoritativeOrderPayment(
          orderPayments,
          payment.providerPaymentId,
        );
        if (authoritative) {
          paymentSnapshot = authoritative;
        }
      }
    }

    if (!paymentSnapshot && !orderSnapshot) {
      return { ok: true, outcome: "no_provider_state", payment };
    }

    // If order is marked paid in provider even without payment entity, normalize to captured
    let targetStatus = paymentSnapshot?.status || payment.status;
    if (!paymentSnapshot && orderSnapshot?.providerStatus === "paid") {
      targetStatus = "captured";
    }

    const actor = auth ? getReviewerCode(auth) : "reconciliation_job";

    const hasOpenRefundAttempts =
      (payment.reservedRefundAmountMinor || 0) > 0 ||
      (Array.isArray(payment.refundAttempts) &&
        payment.refundAttempts.some((entry) =>
          ["reserved", "provider_accepted", "reconciliation_required"].includes(
            entry.status,
          ),
        ));

    // When a refund attempt is open/uncertain, query the provider's refunds
    // list if supported so we can settle by exact refund ID / attemptId.
    let providerRefunds = null;
    if (
      hasOpenRefundAttempts &&
      (paymentSnapshot?.providerPaymentId || payment.providerPaymentId) &&
      typeof provider.fetchPaymentRefunds === "function"
    ) {
      try {
        const fetched = await provider.fetchPaymentRefunds(
          paymentSnapshot?.providerPaymentId || payment.providerPaymentId,
        );
        if (Array.isArray(fetched)) {
          providerRefunds = fetched;
        }
      } catch (refundLookupErr) {
        logPaymentEvent("warn", "reconciliation_refund_lookup_failed", {
          correlationId,
          paymentId: String(payment._id),
          error: sanitizeFailureMessage(refundLookupErr?.message),
        });
      }
    }

    const authoritativeRefundedMinor =
      Number.isFinite(Number(paymentSnapshot?.amountRefundedMinor)) &&
      Number(paymentSnapshot.amountRefundedMinor) > 0
        ? Number(paymentSnapshot.amountRefundedMinor)
        : null;

    if (Array.isArray(providerRefunds) && providerRefunds.length > 0) {
      let lastTxResult = null;
      const recordedRefundIds = new Set(payment.refundIds || []);
      for (const ref of providerRefunds) {
        const refStatus = String(ref.status || "").toLowerCase();
        const attemptId = ref.notes?.attemptId || null;
        if (refStatus === "failed") {
          lastTxResult = await withTransaction(async (session) => {
            return paymentService.applyProviderEventToPayment({
              provider,
              normalizedEvent: {
                eventType: "reconcile.refund.failed",
                provider: payment.provider,
                providerOrderId:
                  paymentSnapshot?.providerOrderId || payment.providerOrderId,
                providerPaymentId:
                  ref.providerPaymentId ||
                  paymentSnapshot?.providerPaymentId ||
                  payment.providerPaymentId,
                refundId: ref.refundId,
                refundAttemptId: attemptId,
                providerStatus: ref.status,
                targetStatus: "refund_failed_audit",
                amountMinor: ref.amountMinor,
                refundDeltaMinor: ref.amountMinor,
                currency: ref.currency || payment.currency,
                notes: ref.notes || {},
                failureCode: "REFUND_FAILED",
                failureMessageSafe: "Refund failed at gateway",
                occurredAt: ref.occurredAt || new Date(),
                requiresAuthoritativeFetch: false,
              },
              authoritativeSnapshot: paymentSnapshot,
              source,
              performedBy: actor,
              correlationId,
              session,
            });
          });
        } else if (refStatus === "processed" || refStatus === "completed") {
          const isNew = !recordedRefundIds.has(ref.refundId);
          lastTxResult = await withTransaction(async (session) => {
            return paymentService.applyProviderEventToPayment({
              provider,
              normalizedEvent: {
                eventType: "reconcile.refund.processed",
                provider: payment.provider,
                providerOrderId:
                  paymentSnapshot?.providerOrderId || payment.providerOrderId,
                providerPaymentId:
                  ref.providerPaymentId ||
                  paymentSnapshot?.providerPaymentId ||
                  payment.providerPaymentId,
                refundId: ref.refundId,
                refundAttemptId: attemptId,
                providerStatus: ref.status,
                targetStatus: "partially_refunded",
                amountMinor:
                  paymentSnapshot?.amountMinor ?? payment.amountMinor,
                refundAmountMinor:
                  authoritativeRefundedMinor ?? ref.amountMinor,
                refundDeltaMinor: ref.amountMinor,
                refundCumulativeMinor: authoritativeRefundedMinor,
                currency: ref.currency || payment.currency,
                notes: ref.notes || {},
                occurredAt: ref.occurredAt || new Date(),
                requiresAuthoritativeFetch: false,
              },
              authoritativeSnapshot: paymentSnapshot,
              source,
              performedBy: actor,
              correlationId,
              session,
            });
          });
          if (isNew && lastTxResult?.emailEffect?.emailType) {
            await dispatchPostCommitPaymentEffects(lastTxResult.emailEffect);
          }
          recordedRefundIds.add(ref.refundId);
        } else if (ref.refundId && attemptId) {
          // Pending/created at the gateway: attach the providerRefundId while
          // keeping the balance reserved until finalized.
          await Payment.updateOne(
            {
              _id: payment._id,
              refundAttempts: {
                $elemMatch: {
                  attemptId,
                  status: { $in: ["reserved", "reconciliation_required"] },
                },
              },
            },
            {
              $set: {
                "refundAttempts.$.providerRefundId": ref.refundId,
                "refundAttempts.$.updatedAt": new Date(),
              },
            },
          );
        }
      }

      if (lastTxResult) {
        return {
          ok: true,
          outcome: lastTxResult.outcome,
          reason: lastTxResult.reason || null,
          payment: lastTxResult.payment || payment,
          registration: lastTxResult.registration || null,
        };
      }
    }

    const normalizedEvent = {
      eventType: `reconcile.${targetStatus}`,
      provider: payment.provider,
      providerOrderId:
        paymentSnapshot?.providerOrderId ||
        orderSnapshot?.providerOrderId ||
        payment.providerOrderId,
      providerPaymentId:
        paymentSnapshot?.providerPaymentId || payment.providerPaymentId,
      providerStatus:
        paymentSnapshot?.providerStatus || orderSnapshot?.providerStatus,
      targetStatus,
      amountMinor:
        paymentSnapshot?.amountMinor ??
        orderSnapshot?.amountPaidMinor ??
        orderSnapshot?.amountMinor ??
        payment.amountMinor,
      refundAmountMinor: paymentSnapshot?.amountRefundedMinor || 0,
      refundCumulativeMinor: authoritativeRefundedMinor,
      currency:
        paymentSnapshot?.currency ||
        orderSnapshot?.currency ||
        payment.currency,
      notes:
        (paymentSnapshot?.notes && Object.keys(paymentSnapshot.notes).length > 0
          ? paymentSnapshot.notes
          : orderSnapshot?.notes) || {},
      failureCode: paymentSnapshot?.failureCode || null,
      failureMessageSafe: paymentSnapshot?.failureMessageSafe || null,
      occurredAt: paymentSnapshot?.capturedAt || new Date(),
      requiresAuthoritativeFetch: false,
    };

    const txResult = await withTransaction(async (session) => {
      return paymentService.applyProviderEventToPayment({
        provider,
        normalizedEvent,
        authoritativeSnapshot: paymentSnapshot,
        source,
        performedBy: actor,
        correlationId,
        session,
      });
    });

    if (txResult.outcome === "reconciliation_required") {
      emitPaymentAlert("UNRESOLVED_RECONCILIATION_MISMATCH", {
        correlationId,
        paymentId: String(payment._id),
        registrationId: String(payment.registrationId),
        clubId: String(payment.clubId),
        reason: txResult.reason,
      });
    }

    await dispatchPostCommitPaymentEffects(txResult.emailEffect);

    return {
      ok: true,
      outcome: txResult.outcome,
      reason: txResult.reason || null,
      payment: txResult.payment || payment,
      registration: txResult.registration || null,
    };
  },

  async reconcilePendingPayments({
    limit = 50,
    clubId = null,
    correlationId = generateCorrelationId("recjob"),
  } = {}) {
    const retryWindowCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const filter = {
      $or: [
        {
          status: {
            $in: ["checkout_started", "authorized", "reconciliation_required"],
          },
        },
        {
          status: "failed",
          updatedAt: { $gte: retryWindowCutoff },
          providerOrderId: { $ne: null },
        },
        {
          refundAttempts: {
            $elemMatch: {
              status: {
                $in: ["reserved", "provider_accepted", "reconciliation_required"],
              },
            },
          },
        },
      ],
    };

    if (clubId) {
      filter.clubId = clubId;
    }

    const candidates = await Payment.find(filter)
      .sort({ updatedAt: 1 })
      .limit(Math.min(200, Math.max(1, Number(limit) || 50)));

    const backlogCount = await Payment.countDocuments({
      status: {
        $in: ["checkout_started", "authorized", "reconciliation_required"],
      },
      ...(clubId ? { clubId } : {}),
    });

    const threshold = Number(
      process.env.PAYMENT_RECONCILIATION_BACKLOG_THRESHOLD ||
        DEFAULT_BACKLOG_ALERT_THRESHOLD,
    );
    if (backlogCount >= threshold) {
      emitPaymentAlert("RECONCILIATION_BACKLOG_EXCEEDED", {
        correlationId,
        backlogCount,
        threshold,
        clubId: clubId ? String(clubId) : "all",
      });
    }

    const summary = {
      checked: candidates.length,
      reconciled: 0,
      mismatches: 0,
      errors: 0,
      backlogCount,
    };

    for (const candidate of candidates) {
      try {
        const res = await this.reconcilePayment({
          paymentId: candidate._id,
          source: "scheduled_reconciliation",
          reason: "Scheduled provider state reconciliation",
          correlationId,
        });
        if (res.outcome === "reconciliation_required") {
          summary.mismatches++;
        } else if (res.outcome === "processed" || res.outcome === "already_captured") {
          summary.reconciled++;
        }
      } catch (err) {
        summary.errors++;
        logPaymentEvent("error", "scheduled_reconciliation_item_failed", {
          correlationId,
          paymentId: String(candidate._id),
          error: sanitizeFailureMessage(err?.message, "reconciliation error"),
        });
      }
    }

    return summary;
  },

  async getReconciliationQueue({ auth, query = {} }) {
    const filter = {};
    if (auth?.role !== "platform_admin") {
      if (!auth?.clubId) {
        throw new ForbiddenError("Club association required");
      }
      filter.clubId = auth.clubId;
    } else if (query.clubId && mongoose.Types.ObjectId.isValid(String(query.clubId))) {
      filter.clubId = query.clubId;
    }

    const requestedStatus = typeof query.status === "string" ? query.status.trim() : "";
    if (requestedStatus && requestedStatus !== "all") {
      filter.status = requestedStatus;
    } else if (!requestedStatus) {
      filter.status = {
        $in: [
          "reconciliation_required",
          "checkout_started",
          "authorized",
          "failed",
          "disputed",
          "refunded",
          "partially_refunded",
          "captured",
        ],
      };
    }

    const { page, limit, skip } = parsePagination(query);

    const [total, payments] = await Promise.all([
      Payment.countDocuments(filter),
      Payment.find(filter)
        .populate("registrationId", "regNo studentName studentEmail status paymentState")
        .populate("eventId", "name slug fee")
        .populate("clubId", "name slug")
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const paymentIds = payments.map((p) => p._id);
    const webhookEvents =
      paymentIds.length > 0
        ? await WebhookEvent.find({ paymentId: { $in: paymentIds } })
            .sort({ receivedAt: -1 })
            .select("paymentId providerEventId eventType status attempts receivedAt processedAt lastErrorSafe")
            .lean()
        : [];

    const webhookByPayment = new Map();
    for (const evt of webhookEvents) {
      const key = String(evt.paymentId);
      if (!webhookByPayment.has(key)) {
        webhookByPayment.set(key, evt);
      }
    }

    const items = payments.map((p) => {
      const reg = p.registrationId || {};
      const ev = p.eventId || {};
      const club = p.clubId || {};
      const latestWebhook = webhookByPayment.get(String(p._id)) || null;

      // Participant-safe identifier (masked email + name)
      const email = String(reg.studentEmail || "");
      const [localPart, domainPart] = email.split("@");
      const maskedEmail =
        localPart && domainPart
          ? `${localPart.slice(0, 2)}***@${domainPart}`
          : null;

      return {
        id: String(p._id),
        registrationId: reg._id ? String(reg._id) : null,
        regNo: reg.regNo || null,
        participantName: reg.studentName || "Participant",
        participantIdentifier: maskedEmail || reg.studentName || String(p.registrationId),
        registrationStatus: reg.status || null,
        registrationPaymentState: reg.paymentState || null,
        event: ev._id
          ? { id: String(ev._id), name: ev.name, slug: ev.slug, fee: ev.fee }
          : null,
        club: club._id
          ? { id: String(club._id), name: club.name, slug: club.slug }
          : null,
        provider: p.provider,
        expectedAmountMinor: p.amountMinor,
        expectedAmountMajor: fromMinorUnits(p.amountMinor),
        receivedAmountMinor: p.amountReceivedMinor ?? null,
        receivedAmountMajor:
          p.amountReceivedMinor !== null && p.amountReceivedMinor !== undefined
            ? fromMinorUnits(p.amountReceivedMinor)
            : null,
        currency: p.currency,
        providerOrderId: p.providerOrderId || null,
        providerPaymentId: p.providerPaymentId || null,
        internalStatus: p.status,
        providerStatus: p.providerStatus || null,
        lastWebhookEvent: latestWebhook
          ? {
              providerEventId: latestWebhook.providerEventId,
              eventType: latestWebhook.eventType,
              status: latestWebhook.status,
              attempts: latestWebhook.attempts,
              receivedAt: latestWebhook.receivedAt,
            }
          : p.lastWebhookEventId
            ? { providerEventId: p.lastWebhookEventId }
            : null,
        attemptNumber: p.attemptNumber,
        attempts: latestWebhook?.attempts ?? p.attemptNumber,
        lastReconciliationAt: p.lastProviderSyncAt || null,
        mismatchReason: p.reconciliationReasonSafe || p.failureMessageSafe || null,
        refundAmountMinor: p.refundAmountMinor || 0,
        refundIds: p.refundIds || [],
        disputeId: p.disputeId || null,
        updatedAt: p.updatedAt,
        createdAt: p.createdAt,
      };
    });

    const totalPages = Math.ceil(total / limit);

    return {
      ok: true,
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  },

  startScheduler({ intervalMs } = {}) {
    if (reconciliationTimer) return;
    const enabled =
      process.env.PAYMENT_RECONCILIATION_ENABLED !== undefined
        ? process.env.PAYMENT_RECONCILIATION_ENABLED === "true"
        : process.env.NODE_ENV !== "test";

    if (!enabled) return;

    const ms = Number(
      intervalMs ||
        process.env.PAYMENT_RECONCILIATION_INTERVAL_MS ||
        DEFAULT_RECONCILIATION_INTERVAL_MS,
    );

    reconciliationTimer = setInterval(() => {
      this.reconcilePendingPayments().catch((err) => {
        logPaymentEvent("error", "reconciliation_scheduler_tick_failed", {
          error: sanitizeFailureMessage(err?.message),
        });
      });
    }, ms);

    if (typeof reconciliationTimer.unref === "function") {
      reconciliationTimer.unref();
    }
  },

  stopScheduler() {
    if (reconciliationTimer) {
      clearInterval(reconciliationTimer);
      reconciliationTimer = null;
    }
  },
};

export default paymentReconciliationService;
