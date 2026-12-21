import validateEnv from "../config/env.js";
import paymentService, { getPaymentProvider } from "../services/payments/payment.service.js";
import paymentReconciliationService from "../services/payments/payment-reconciliation.service.js";
import { replayDeadLetterWebhook } from "../services/payments/payment-webhook-worker.service.js";
import { generateCorrelationId } from "../services/payments/payment-logger.js";
import {
  extractRegistrationCredential,
  isLegacyQueryTokenAllowed,
} from "../utils/registration-access.js";

function extractAccessToken(req, res) {
  const credential = extractRegistrationCredential(req, {
    allowQueryToken: isLegacyQueryTokenAllowed(),
  });
  if (credential.usedLegacyQueryToken && res) {
    res.setHeader("X-Deprecated-Auth", "registration-query-token");
  }
  return credential;
}

export async function getPaymentPublicConfig(_req, res) {
  const providerName = (process.env.PAYMENT_PROVIDER || "razorpay").toLowerCase().trim();

  let providerConfig = {
    provider: providerName,
    mode: (process.env.RAZORPAY_MODE || "test").toLowerCase().trim(),
    configured: false,
    currency: "INR",
    keyId: null,
  };

  try {
    const provider = getPaymentProvider(providerName);
    providerConfig = provider.getPublicConfig();
  } catch {
    // Graceful fallback if provider is unconfigured
  }

  return res.json({
    ok: true,
    provider: providerConfig.provider,
    mode: providerConfig.mode,
    configured: Boolean(providerConfig.configured),
    currency: providerConfig.currency || "INR",
    keyId: providerConfig.keyId || null,
  });
}

export async function getPaymentHealth(_req, res) {
  let envConfig = null;
  let valid = false;
  try {
    envConfig = validateEnv({ isTest: process.env.NODE_ENV === "test", silent: true });
    valid = true;
  } catch {
    valid = false;
  }

  const payment = envConfig?.payment || {
    provider: (process.env.PAYMENT_PROVIDER || "razorpay").toLowerCase().trim(),
    mode: (process.env.RAZORPAY_MODE || "test").toLowerCase().trim(),
    configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
    reconciliationEnabled: process.env.PAYMENT_RECONCILIATION_ENABLED === "true",
    queueDriver: (process.env.PAYMENT_QUEUE_DRIVER || "mongodb").toLowerCase().trim(),
  };

  const healthy = valid && payment.configured && payment.webhookConfigured;

  return res.status(healthy ? 200 : 503).json({
    ok: healthy,
    service: "zephyr-payments",
    status: healthy ? "ready" : "degraded",
    payment,
  });
}

export async function createPaymentOrder(req, res, next) {
  try {
    const correlationId = req.get("x-correlation-id") || generateCorrelationId("ord");
    const result = await paymentService.createOrderForRegistration({
      registrationId: req.params.id,
      accessToken: extractAccessToken(req, res),
      auth: req.auth || null,
      correlationId,
    });
    return res.status(result.reused ? 200 : 201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function confirmPaymentAttempt(req, res, next) {
  try {
    const correlationId = req.get("x-correlation-id") || generateCorrelationId("cb");
    const result = await paymentService.confirmAttemptCallback({
      registrationId: req.params.id,
      accessToken: extractAccessToken(req, res),
      auth: req.auth || null,
      body: req.body || {},
      correlationId,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getPaymentStatus(req, res, next) {
  try {
    const result = await paymentService.getPaymentStatus({
      registrationId: req.params.id,
      accessToken: extractAccessToken(req, res),
      auth: req.auth || null,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function reconcilePayment(req, res, next) {
  try {
    const correlationId = req.get("x-correlation-id") || generateCorrelationId("rec");
    const result = await paymentReconciliationService.reconcilePayment({
      paymentId: req.params.id,
      auth: req.auth,
      reason: req.body?.reason,
      source: "manual_reconciliation",
      correlationId,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function refundPayment(req, res, next) {
  try {
    const correlationId = req.get("x-correlation-id") || generateCorrelationId("ref");
    const result = await paymentService.refundPayment({
      paymentId: req.params.id,
      amountMinor: req.body?.amountMinor,
      reason: req.body?.reason,
      auth: req.auth,
      correlationId,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function replayWebhookEvent(req, res, next) {
  try {
    const result = await replayDeadLetterWebhook({
      id: req.params.id,
      auth: req.auth,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getReconciliationQueue(req, res, next) {
  try {
    const result = await paymentReconciliationService.getReconciliationQueue({
      auth: req.auth,
      query: req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export default {
  getPaymentPublicConfig,
  getPaymentHealth,
  createPaymentOrder,
  confirmPaymentAttempt,
  getPaymentStatus,
  reconcilePayment,
  refundPayment,
  getReconciliationQueue,
  replayWebhookEvent,
};
