import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireClub } from "../utils/auth.js";
import { optionalAuthenticate } from "../middleware/authenticate.js";
import {
  confirmPaymentAttempt,
  createPaymentOrder,
  getPaymentHealth,
  getPaymentPublicConfig,
  getPaymentStatus,
  getReconciliationQueue,
  reconcilePayment,
  refundPayment,
  replayWebhookEvent,
} from "../controllers/payment.controller.js";

const router = Router();

const paymentOrderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
  message: {
    error: "Too many payment attempts. Please wait a few minutes before retrying.",
  },
});

// Public payment configuration & health checks (no secrets exposed)
router.get("/payments/config", getPaymentPublicConfig);
router.get("/payments/health", getPaymentHealth);

// Participant registration payment endpoints
router.post(
  "/registrations/:id/payment/order",
  paymentOrderLimiter,
  optionalAuthenticate,
  createPaymentOrder,
);
router.post(
  "/registrations/:id/payment/confirm-attempt",
  paymentOrderLimiter,
  optionalAuthenticate,
  confirmPaymentAttempt,
);
router.get(
  "/registrations/:id/payment/status",
  optionalAuthenticate,
  getPaymentStatus,
);

// Admin payment reconciliation & refund endpoints (club-admin scoped)
router.get("/admin/payments/reconciliation-queue", requireClub, getReconciliationQueue);
router.post("/admin/payments/webhooks/:id/replay", requireClub, replayWebhookEvent);
router.post("/admin/payments/:id/reconcile", requireClub, reconcilePayment);
router.post("/admin/payments/:id/refund", requireClub, refundPayment);

export default router;
