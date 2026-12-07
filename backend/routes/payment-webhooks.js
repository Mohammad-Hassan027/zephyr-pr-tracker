import express, { Router } from "express";
import rateLimit from "express-rate-limit";
import { razorpayWebhookController } from "../controllers/payment-webhook.controller.js";

const router = Router();

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
  message: {
    error: "Too many webhook requests.",
  },
});

// Raw body parser MUST run before express.json() so HMAC verification uses the exact raw Buffer
router.post(
  "/razorpay",
  webhookLimiter,
  express.raw({ type: "application/json", limit: "256kb" }),
  razorpayWebhookController,
);

export default router;
