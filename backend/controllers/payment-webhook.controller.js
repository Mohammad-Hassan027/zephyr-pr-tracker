import { ingestWebhook } from "../services/payments/payment-webhook-worker.service.js";
import { generateCorrelationId } from "../services/payments/payment-logger.js";

export async function razorpayWebhookController(req, res, next) {
  try {
    const correlationId = req.get("x-correlation-id") || generateCorrelationId("whk");
    const rawBodyBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

    const result = await ingestWebhook({
      providerName: "razorpay",
      rawBodyBuffer,
      headers: req.headers,
      correlationId,
      enqueueAsync: true,
    });

    return res.status(200).json({
      ok: true,
      duplicate: result.duplicate,
      eventId: result.eventId,
    });
  } catch (err) {
    return next(err);
  }
}

export default {
  razorpayWebhookController,
};
