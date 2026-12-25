import crypto from "node:crypto";
import { sanitizeRefundAttemptId } from "./payment-state.js";

const REDACTED_KEYS = [
  "signature",
  "secret",
  "token",
  "password",
  "authorization",
  "cookie",
  "key_secret",
  "keysecret",
  "webhooksecret",
  "email",
  "contact",
  "phone",
  "vpa",
  "card",
  "bank",
  "wallet",
  "acquirer_data",
];

const alertSubscribers = new Set();
const recentAlerts = [];

export function generateCorrelationId(prefix = "pay") {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function redactForPaymentLog(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 5) return "[TRUNCATED]";
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactForPaymentLog(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      const lower = key.toLowerCase();
      if (REDACTED_KEYS.some((rk) => lower.includes(rk))) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = redactForPaymentLog(val, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === "string") {
    if (/rzp_(?:test|live)_[A-Za-z0-9]+/i.test(value)) {
      return "[REDACTED_KEY]";
    }
    return value.length > 300 ? `${value.slice(0, 300)}...` : value;
  }
  return value;
}

export function redactWebhookPayload(payload) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const entityPayment = payload?.payload?.payment?.entity || null;
  const entityOrder = payload?.payload?.order?.entity || null;
  const entityRefund = payload?.payload?.refund?.entity || null;
  const entityDispute = payload?.payload?.dispute?.entity || null;

  const safeNotes = (notes) => {
    if (!notes || typeof notes !== "object") return undefined;
    const sanitizedAttemptId = sanitizeRefundAttemptId(notes.attemptId);
    return {
      registrationId: notes.registrationId || null,
      eventId: notes.eventId || null,
      clubId: notes.clubId || null,
      registrationPublicId: notes.registrationPublicId || null,
      schemaVersion: notes.schemaVersion || null,
      ...(sanitizedAttemptId ? { attemptId: sanitizedAttemptId } : {}),
    };
  };

  return {
    event: payload.event || null,
    entity: payload.entity || null,
    created_at: payload.created_at || null,
    contains: Array.isArray(payload.contains) ? payload.contains : undefined,
    payment: entityPayment
      ? {
          id: entityPayment.id || null,
          order_id: entityPayment.order_id || null,
          status: entityPayment.status || null,
          amount: entityPayment.amount ?? null,
          currency: entityPayment.currency || null,
          method: entityPayment.method || null,
          captured: entityPayment.captured ?? null,
          amount_refunded: entityPayment.amount_refunded ?? null,
          error_code: entityPayment.error_code || null,
          error_reason: entityPayment.error_reason || null,
          notes: safeNotes(entityPayment.notes),
        }
      : undefined,
    order: entityOrder
      ? {
          id: entityOrder.id || null,
          status: entityOrder.status || null,
          amount: entityOrder.amount ?? null,
          amount_paid: entityOrder.amount_paid ?? null,
          amount_due: entityOrder.amount_due ?? null,
          currency: entityOrder.currency || null,
          receipt: entityOrder.receipt || null,
          notes: safeNotes(entityOrder.notes),
        }
      : undefined,
    refund: entityRefund
      ? {
          id: entityRefund.id || null,
          payment_id: entityRefund.payment_id || null,
          amount: entityRefund.amount ?? null,
          currency: entityRefund.currency || null,
          status: entityRefund.status || null,
          notes: safeNotes(entityRefund.notes),
        }
      : undefined,
    dispute: entityDispute
      ? {
          id: entityDispute.id || null,
          payment_id: entityDispute.payment_id || null,
          amount: entityDispute.amount ?? null,
          currency: entityDispute.currency || null,
          status: entityDispute.status || null,
          reason_code: entityDispute.reason_code || null,
          phase: entityDispute.phase || null,
        }
      : undefined,
  };
}

export function encryptRawWebhookPayload(rawBuffer) {
  const keyHex = process.env.PAYMENT_WEBHOOK_ENCRYPTION_KEY;
  if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex.trim()) || !Buffer.isBuffer(rawBuffer)) {
    return null;
  }
  const key = Buffer.from(keyHex.trim(), "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(rawBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]);
}

export function logPaymentEvent(level, event, details = {}) {
  if (process.env.SUPPRESS_PAYMENT_LOGS === "true") return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    domain: "payments",
    event,
    ...redactForPaymentLog(details),
  };

  if (process.env.NODE_ENV === "test" && level === "info") {
    return;
  }

  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

export function emitPaymentAlert(alertType, details = {}) {
  const alertRecord = {
    ts: new Date().toISOString(),
    alertType,
    ...redactForPaymentLog(details),
  };
  recentAlerts.push(alertRecord);
  if (recentAlerts.length > 200) {
    recentAlerts.shift();
  }

  for (const subscriber of alertSubscribers) {
    try {
      subscriber(alertRecord);
    } catch {
      // Never break payment flow due to alert subscriber errors
    }
  }

  if (process.env.SUPPRESS_PAYMENT_LOGS !== "true") {
    console.warn(
      JSON.stringify({
        ts: alertRecord.ts,
        level: "alert",
        domain: "payments",
        ...alertRecord,
      }),
    );
  }

  return alertRecord;
}

export function subscribePaymentAlerts(fn) {
  alertSubscribers.add(fn);
  return () => alertSubscribers.delete(fn);
}

export function getRecentPaymentAlerts() {
  return [...recentAlerts];
}

export function clearPaymentAlerts() {
  recentAlerts.length = 0;
}

export default {
  generateCorrelationId,
  redactForPaymentLog,
  redactWebhookPayload,
  encryptRawWebhookPayload,
  logPaymentEvent,
  emitPaymentAlert,
  subscribePaymentAlerts,
  getRecentPaymentAlerts,
  clearPaymentAlerts,
};
