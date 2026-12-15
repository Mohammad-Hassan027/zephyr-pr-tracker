import os from "node:os";
import crypto from "node:crypto";
import mongoose from "mongoose";
import NotificationOutbox from "../../models/NotificationOutbox.js";
import { createEmailProvider } from "./providers/index.js";
import { notificationQueue } from "./notification-queue.service.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors.js";
import { getReviewerCode } from "../../policies/registration.policy.js";
import { parsePagination } from "../../validators/registration.validators.js";

const DEFAULT_POLL_INTERVAL_MS = 5_000;
const DEFAULT_BATCH_SIZE = 20;
const DEFAULT_LEASE_MS = 60_000;
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_BASE_RETRY_DELAY_MS = 5_000;

export function getNotificationWorkerConfig() {
  const isTest = process.env.NODE_ENV === "test";
  const rawDriver = (
    process.env.NOTIFICATION_QUEUE_DRIVER ||
    (isTest ? "auto" : "mongodb")
  )
    .toLowerCase()
    .trim();

  const pollIntervalMs = Math.max(
    500,
    Number(process.env.NOTIFICATION_POLL_INTERVAL_MS) || DEFAULT_POLL_INTERVAL_MS,
  );
  const batchSize = Math.min(
    100,
    Math.max(1, Number(process.env.NOTIFICATION_BATCH_SIZE) || DEFAULT_BATCH_SIZE),
  );
  const leaseMs = Math.max(
    1000,
    Number(process.env.NOTIFICATION_LEASE_MS) || DEFAULT_LEASE_MS,
  );
  const maxAttempts = Math.min(
    20,
    Math.max(1, Number(process.env.NOTIFICATION_MAX_ATTEMPTS) || DEFAULT_MAX_ATTEMPTS),
  );
  const baseRetryDelayMs = Math.max(
    10,
    Number(process.env.NOTIFICATION_RETRY_BASE_DELAY_MS) || DEFAULT_BASE_RETRY_DELAY_MS,
  );

  const enabled = process.env.NOTIFICATION_WORKER_ENABLED !== "false";

  return {
    driver: rawDriver,
    enabled,
    pollIntervalMs,
    batchSize,
    leaseMs,
    maxAttempts,
    baseRetryDelayMs,
  };
}

export function sanitizeNotificationError(rawMessage, fallback = "Notification delivery failed") {
  if (!rawMessage || typeof rawMessage !== "string") return fallback;
  const scrubbed = rawMessage
    .replace(/(rzp_(?:test|live)_[A-Za-z0-9]+|whsec_[A-Za-z0-9]+|Bearer\s+[A-Za-z0-9._-]+)/gi, "[REDACTED]")
    .replace(/#token=[^\s&"']+/gi, "#token=[REDACTED]")
    .trim();
  if (!scrubbed) return fallback;
  return scrubbed.length > 280 ? `${scrubbed.slice(0, 280)}...` : scrubbed;
}

export function maskEmailAddress(email) {
  if (!email || typeof email !== "string") return "***";
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 1) {
    return atIdx > 0 ? `*${trimmed.slice(atIdx)}` : "***";
  }
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***${domain}`;
}

export function serializeOutboxAdminItem(doc) {
  const recipients = Array.isArray(doc.recipient) ? doc.recipient : [];
  return {
    id: String(doc._id),
    entityType: doc.entityType,
    entityId: doc.entityId,
    eventType: doc.eventType,
    recipientMasked: recipients.map(maskEmailAddress),
    recipientCount: recipients.length,
    status: doc.status,
    attempts: doc.attempts ?? 0,
    maxAttempts: doc.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    nextAttemptAt: doc.nextAttemptAt ? new Date(doc.nextAttemptAt).toISOString() : null,
    lastErrorSafe: doc.lastErrorSafe || null,
    providerName: doc.providerName || null,
    providerMessageId: doc.providerMessageId || null,
    sentAt: doc.sentAt ? new Date(doc.sentAt).toISOString() : null,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
    auditHistory: Array.isArray(doc.auditHistory)
      ? doc.auditHistory.map((entry) => ({
          action: entry.action,
          fromStatus: entry.fromStatus || null,
          toStatus: entry.toStatus,
          performedBy: entry.performedBy || null,
          note: entry.note || null,
          timestamp: entry.timestamp ? new Date(entry.timestamp).toISOString() : null,
        }))
      : [],
  };
}

function isPermanentDeliveryError(errOrResult) {
  const msg = String(errOrResult?.error || errOrResult?.message || "").toLowerCase();
  if (!msg) return false;
  return (
    msg.includes("missing recipient") ||
    msg.includes("invalid recipient") ||
    msg.includes("no recipients defined") ||
    msg.includes("missing payload")
  );
}

export class NotificationOutboxWorker {
  constructor(options = {}) {
    this.workerId =
      options.workerId ||
      `notif_${os.hostname()}_${process.pid}_${crypto.randomBytes(3).toString("hex")}`;
    this.provider = options.provider || createEmailProvider();
    this.activePromises = new Set();
    this.pollTimer = null;
    this.nudgeScheduled = false;
    this.isShuttingDown = false;
  }

  setProvider(provider) {
    if (provider) {
      this.provider = provider;
    }
  }

  getProvider() {
    return this.provider;
  }

  shouldUseDurableOutbox() {
    const cfg = getNotificationWorkerConfig();
    if (cfg.driver === "memory") return false;
    if (cfg.driver === "mongodb") {
      return Boolean(mongoose.connection && mongoose.connection.readyState === 1);
    }
    // "auto" (test default): use durable MongoDB when connected, fallback in unit tests without DB
    return Boolean(mongoose.connection && mongoose.connection.readyState === 1);
  }

  /**
   * Idempotently enqueues a notification into MongoDB NotificationOutbox.
   * Deduplicates via unique index on dedupKey.
   */
  async enqueue({
    clubId = null,
    entityType = "registration",
    entityId,
    eventType,
    recipient,
    dedupKey,
    payload,
    maxAttempts,
    session = null,
    nudgeWorker = true,
  }) {
    const cfg = getNotificationWorkerConfig();
    const recipients = (Array.isArray(recipient) ? recipient : [recipient])
      .map((r) => (typeof r === "string" ? r.trim() : ""))
      .filter(Boolean);

    if (recipients.length === 0) {
      return { enqueued: false, reason: "missing_recipient_email", dedupKey };
    }

    const normalizedClubId =
      clubId && mongoose.Types.ObjectId.isValid(String(clubId))
        ? new mongoose.Types.ObjectId(String(clubId))
        : null;

    const docPayload = {
      clubId: normalizedClubId,
      entityType: String(entityType || "registration"),
      entityId: String(entityId || recipients[0]),
      eventType: String(eventType || "generic"),
      recipient: recipients,
      dedupKey: String(dedupKey),
      payload: {
        subject: payload?.subject || "",
        html: payload?.html || "",
        text: payload?.text || "",
        from: payload?.from || undefined,
        replyTo: payload?.replyTo || undefined,
      },
      status: "pending",
      attempts: 0,
      maxAttempts: maxAttempts || cfg.maxAttempts,
      nextAttemptAt: new Date(),
      auditHistory: [
        {
          action: "enqueued",
          fromStatus: null,
          toStatus: "pending",
          performedBy: "system",
          note: `Notification queued for ${eventType}`,
          timestamp: new Date(),
        },
      ],
    };

    try {
      let created;
      if (session) {
        [created] = await NotificationOutbox.create([docPayload], { session });
      } else {
        created = await NotificationOutbox.create(docPayload);
      }

      if (nudgeWorker && !this.isShuttingDown) {
        this.nudge();
      }

      return {
        enqueued: true,
        durable: true,
        id: String(created._id),
        dedupKey: created.dedupKey,
      };
    } catch (err) {
      if (err?.code === 11000) {
        return {
          enqueued: false,
          durable: true,
          reason: "duplicate_suppressed",
          dedupKey: String(dedupKey),
        };
      }
      throw err;
    }
  }

  /**
   * Schedules an immediate non-blocking batch run without piling up concurrent triggers.
   */
  nudge() {
    if (this.nudgeScheduled || this.isShuttingDown) return;
    if (!mongoose.connection || mongoose.connection.readyState !== 1) return;

    this.nudgeScheduled = true;
    setImmediate(() => {
      this.nudgeScheduled = false;
      if (this.isShuttingDown) return;
      const runPromise = this.processAvailable().catch(() => {}).finally(() => {
        this.activePromises.delete(runPromise);
      });
      this.activePromises.add(runPromise);
    });
  }

  /**
   * Atomically claims the next due pending/failed notification or expired processing lease.
   */
  async claimNext({ leaseMs } = {}) {
    if (this.isShuttingDown) return null;
    if (!mongoose.connection || mongoose.connection.readyState !== 1) return null;

    const cfg = getNotificationWorkerConfig();
    const effectiveLeaseMs = leaseMs ?? cfg.leaseMs;
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + effectiveLeaseMs);

    return NotificationOutbox.findOneAndUpdate(
      {
        $or: [
          {
            status: { $in: ["pending", "failed"] },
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
        sort: { nextAttemptAt: 1, createdAt: 1 },
        returnDocument: "after",
      },
    ).select("+payload");
  }

  /**
   * Claims and delivers one outbox notification with bounded exponential backoff & DLQ.
   */
  async processNext({
    provider = this.provider,
    leaseMs,
    baseRetryDelayMs,
  } = {}) {
    if (this.isShuttingDown) return null;

    const claimed = await this.claimNext({ leaseMs });
    if (!claimed) return null;

    const cfg = getNotificationWorkerConfig();
    const effectiveBaseDelayMs = baseRetryDelayMs ?? cfg.baseRetryDelayMs;
    const start = Date.now();
    let result = null;
    let errorMsg = null;

    try {
      if (!claimed.payload || !claimed.payload.subject) {
        throw new Error("Missing payload for notification delivery");
      }

      const recipientArg =
        claimed.recipient.length === 1 ? claimed.recipient[0] : claimed.recipient;

      result = await provider.sendEmail({
        to: recipientArg,
        subject: claimed.payload.subject,
        html: claimed.payload.html,
        text: claimed.payload.text,
        from: claimed.payload.from,
        replyTo: claimed.payload.replyTo,
        metadata: {
          entityType: claimed.entityType,
          entityId: claimed.entityId,
          eventType: claimed.eventType,
          outboxId: String(claimed._id),
        },
      });

      if (!result || result.ok === false) {
        const errText = result?.error || "Email provider returned failure";
        const err = new Error(errText);
        if (result) err.providerResult = result;
        throw err;
      }

      await NotificationOutbox.updateOne(
        { _id: claimed._id, lockedBy: this.workerId },
        {
          $set: {
            status: "sent",
            sentAt: new Date(),
            providerName: result.provider || provider.name || null,
            providerMessageId: result.messageId || null,
            lastErrorSafe: null,
            lockedAt: null,
            lockedBy: null,
            leaseExpiresAt: null,
          },
          $push: {
            auditHistory: {
              action: "delivered",
              fromStatus: "processing",
              toStatus: "sent",
              performedBy: this.workerId,
              note: result.messageId ? `Message ID: ${result.messageId}` : "Delivered",
              timestamp: new Date(),
            },
          },
        },
      );

      this._recordQueueMirror({
        dedupKey: claimed.dedupKey,
        eventType: claimed.eventType,
        entityId: claimed.entityId,
        durationMs: Date.now() - start,
        result,
        error: null,
      });

      return { id: String(claimed._id), status: "sent", dedupKey: claimed.dedupKey };
    } catch (err) {
      errorMsg = err?.message || String(err);
      const safeError = sanitizeNotificationError(errorMsg);
      const permanent = isPermanentDeliveryError(err?.providerResult || err);
      const maxAttempts = claimed.maxAttempts || cfg.maxAttempts;
      const exhausted = claimed.attempts >= maxAttempts;

      const failedResult = err?.providerResult || {
        ok: false,
        error: safeError,
        provider: provider?.name || "unknown",
      };

      if (permanent || exhausted) {
        await NotificationOutbox.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: "dead_letter",
              lastErrorSafe: safeError,
              lockedAt: null,
              lockedBy: null,
              leaseExpiresAt: null,
            },
            $push: {
              auditHistory: {
                action: "dead_lettered",
                fromStatus: "processing",
                toStatus: "dead_letter",
                performedBy: this.workerId,
                note: permanent
                  ? `Permanent delivery error: ${safeError}`
                  : `Exhausted ${claimed.attempts}/${maxAttempts} attempts: ${safeError}`,
                timestamp: new Date(),
              },
            },
          },
        );

        this._recordQueueMirror({
          dedupKey: claimed.dedupKey,
          eventType: claimed.eventType,
          entityId: claimed.entityId,
          durationMs: Date.now() - start,
          result: failedResult,
          error: safeError,
        });

        return { id: String(claimed._id), status: "dead_letter", error: safeError };
      }

      const backoffMs =
        effectiveBaseDelayMs * Math.pow(2, Math.max(0, claimed.attempts - 1));
      const nextAttemptAt = new Date(Date.now() + backoffMs);

      await NotificationOutbox.updateOne(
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
          $push: {
            auditHistory: {
              action: "retry_scheduled",
              fromStatus: "processing",
              toStatus: "failed",
              performedBy: this.workerId,
              note: `Attempt ${claimed.attempts}/${maxAttempts} failed; next retry at ${nextAttemptAt.toISOString()} (${safeError})`,
              timestamp: new Date(),
            },
          },
        },
      );

      this._recordQueueMirror({
        dedupKey: claimed.dedupKey,
        eventType: claimed.eventType,
        entityId: claimed.entityId,
        durationMs: Date.now() - start,
        result: failedResult,
        error: safeError,
      });

      return { id: String(claimed._id), status: "failed", error: safeError, nextAttemptAt };
    }
  }

  _recordQueueMirror(entry) {
    notificationQueue.history.push({
      ...entry,
      timestamp: new Date(),
    });
    if (notificationQueue.history.length > 500) {
      notificationQueue.history.splice(0, notificationQueue.history.length - 500);
    }
  }

  async processAvailable({ maxBatch, provider, leaseMs, baseRetryDelayMs } = {}) {
    if (this.isShuttingDown) return 0;
    const cfg = getNotificationWorkerConfig();
    const limit = maxBatch ?? cfg.batchSize;
    let processed = 0;

    for (let i = 0; i < limit; i++) {
      if (this.isShuttingDown) break;
      const outcome = await this.processNext({
        provider: provider || this.provider,
        leaseMs,
        baseRetryDelayMs,
      });
      if (!outcome) break;
      processed++;
    }
    return processed;
  }

  async drain({ maxBatch = 100 } = {}) {
    while (true) {
      if (this.nudgeScheduled) {
        await new Promise((resolve) => setImmediate(resolve));
        continue;
      }
      if (this.activePromises.size > 0) {
        await Promise.all([...this.activePromises]);
        continue;
      }
      if (this.shouldUseDurableOutbox() && !this.isShuttingDown) {
        const processed = await this.processAvailable({ maxBatch });
        if (processed > 0 || this.activePromises.size > 0 || this.nudgeScheduled) {
          continue;
        }
      }
      break;
    }
  }

  startPolling(intervalMs) {
    const cfg = getNotificationWorkerConfig();
    if (!cfg.enabled || this.pollTimer || process.env.NODE_ENV === "test") return;
    this.isShuttingDown = false;
    const effectiveInterval = intervalMs ?? cfg.pollIntervalMs;

    this.pollTimer = setInterval(() => {
      if (this.isShuttingDown) return;
      const runPromise = this.processAvailable().catch(() => {}).finally(() => {
        this.activePromises.delete(runPromise);
      });
      this.activePromises.add(runPromise);
    }, effectiveInterval);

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

  async shutdown({ drainTimeoutMs = 5000 } = {}) {
    this.isShuttingDown = true;
    this.stopPolling();
    if (this.activePromises.size === 0) return;

    await Promise.race([
      Promise.all([...this.activePromises]),
      new Promise((resolve) => setTimeout(resolve, drainTimeoutMs)),
    ]);
  }

  getWorkerHealth() {
    const cfg = getNotificationWorkerConfig();
    return {
      workerId: this.workerId,
      driver: this.shouldUseDurableOutbox() ? "mongodb" : "memory",
      enabled: cfg.enabled,
      polling: Boolean(this.pollTimer),
      shuttingDown: this.isShuttingDown,
      activeJobs: this.activePromises.size,
      pollIntervalMs: cfg.pollIntervalMs,
      batchSize: cfg.batchSize,
      leaseMs: cfg.leaseMs,
      maxAttempts: cfg.maxAttempts,
    };
  }

  /**
   * Returns tenant-isolated notification counts & paginated safe summaries for admin UI.
   */
  async getAdminOutboxOverview({ auth, query = {} }) {
    if (!auth || (auth.role !== "club" && auth.role !== "admin" && auth.role !== "platform_admin")) {
      throw new ForbiddenError("Club admin access required");
    }

    const baseMatch = {};
    if (auth.role !== "platform_admin") {
      if (!auth.clubId) {
        throw new ForbiddenError("Club identity required");
      }
      baseMatch.clubId = new mongoose.Types.ObjectId(String(auth.clubId));
    } else if (query.clubId && mongoose.Types.ObjectId.isValid(String(query.clubId))) {
      baseMatch.clubId = new mongoose.Types.ObjectId(String(query.clubId));
    }

    const statusParam = typeof query.status === "string" ? query.status.trim().toLowerCase() : "";
    const listMatch = { ...baseMatch };
    if (statusParam === "attention" || !statusParam) {
      listMatch.status = { $in: ["pending", "processing", "failed", "dead_letter"] };
    } else if (statusParam !== "all") {
      listMatch.status = statusParam;
    }

    const { page, limit, skip } = parsePagination(query);

    const [groupedCounts, total, docs] = await Promise.all([
      NotificationOutbox.aggregate([
        { $match: baseMatch },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      NotificationOutbox.countDocuments(listMatch),
      NotificationOutbox.find(listMatch)
        .select("-payload")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const counts = {
      pending: 0,
      processing: 0,
      sent: 0,
      failed: 0,
      dead_letter: 0,
    };
    for (const row of groupedCounts) {
      if (row?._id && Object.prototype.hasOwnProperty.call(counts, row._id)) {
        counts[row._id] = row.count;
      }
    }

    const totalPages = Math.ceil(total / limit);

    return {
      ok: true,
      counts,
      worker: this.getWorkerHealth(),
      items: docs.map(serializeOutboxAdminItem),
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  /**
   * Manually re-queues a failed or dead-letter notification with tenant isolation & audit trail.
   */
  async retryOutboxItem({ id, auth, reason = "" }) {
    if (!auth || (auth.role !== "club" && auth.role !== "admin" && auth.role !== "platform_admin")) {
      throw new ForbiddenError("Club admin access required");
    }

    if (!mongoose.Types.ObjectId.isValid(String(id || ""))) {
      throw new NotFoundError("Notification outbox record not found");
    }

    const doc = await NotificationOutbox.findById(id).select("-payload");
    if (!doc) {
      throw new NotFoundError("Notification outbox record not found");
    }

    if (
      auth.role !== "platform_admin" &&
      (!doc.clubId || String(doc.clubId) !== String(auth.clubId))
    ) {
      throw new ForbiddenError("You cannot retry notifications for another club");
    }

    if (!["dead_letter", "failed"].includes(doc.status)) {
      throw new ConflictError(
        `Cannot retry notification in '${doc.status}' status`,
      );
    }

    const previousStatus = doc.status;
    const actor = getReviewerCode(auth) || auth.clubSlug || "admin";
    const note =
      typeof reason === "string" && reason.trim()
        ? reason.trim()
        : "Manual admin retry";

    doc.status = "pending";
    doc.nextAttemptAt = new Date();
    doc.lockedAt = null;
    doc.lockedBy = null;
    doc.leaseExpiresAt = null;
    if (doc.attempts >= doc.maxAttempts) {
      doc.maxAttempts = doc.attempts + 3;
    }
    doc.auditHistory.push({
      action: "manual_retry",
      fromStatus: previousStatus,
      toStatus: "pending",
      performedBy: actor,
      note,
      timestamp: new Date(),
    });

    await doc.save();
    if (!this.isShuttingDown) {
      this.nudge();
    }

    return {
      ok: true,
      message: "Notification re-queued for delivery",
      item: serializeOutboxAdminItem(doc.toObject()),
    };
  }
}

export const notificationOutboxWorker = new NotificationOutboxWorker();
notificationQueue.registerDurableWorker(notificationOutboxWorker);
export default notificationOutboxWorker;
