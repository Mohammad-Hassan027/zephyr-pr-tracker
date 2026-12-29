import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";

// Security & Config Imports
import validateEnv from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { NotFoundError } from "./utils/errors.js";
import { helmet, apiLimiter, authLimiter } from "./middleware/security.js";

// Route Imports
import authRoutes from "./routes/auth.js";
import clubRoutes from "./routes/clubs.js";
import eventRoutes from "./routes/events.js";
import memberRoutes from "./routes/members.js";
import registrationRoutes from "./routes/registrations.js";
import paymentRoutes from "./routes/payment.routes.js";
import paymentWebhookRoutes from "./routes/payment-webhooks.js";
import notificationRoutes from "./routes/notification.routes.js";
import siteConfigRoutes from "./routes/site-config.js";
import mediaRoutes from "./routes/media.js";
import paymentReconciliationService from "./services/payments/payment-reconciliation.service.js";
import { webhookWorker } from "./services/payments/payment-webhook-worker.service.js";
import { notificationOutboxWorker } from "./services/email/notification-outbox.service.js";
import { getAuthSecret } from "./utils/auth.js";

const app = express();

/**
 * Trust Proxy
 * Required when running behind a reverse proxy (like Render, Heroku, or Nginx)
 * to ensure the rate limiter identifies the correct client IP.
 */
app.set("trust proxy", 1);

// 1. Apply Helmet for secure HTTP headers (XSS protection, Clickjacking, etc.)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: { defaultSrc: ["'self'"] },
    },
    permissionsPolicy: false,
  }),
);

app.use((req, res, next) => {
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  next();
});

// 2. Configure CORS
const allowedOrigin = process.env.CLIENT_ORIGIN || process.env.CLIENT_URL || "";
const corsOrigins = allowedOrigin
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    credentials: true,
  }),
);

// 2b. Mount Raw-Body Payment Webhooks BEFORE express.json()
app.use("/api/webhooks", paymentWebhookRoutes);

// 3. Body Parser with limit
app.use(express.json({ limit: "5mb" }));

// 4. Apply Rate Limiters
// Global API limiter
app.use("/api/", apiLimiter);

// Specific limiters for sensitive routes (login & registration endpoints)
app.use("/api/clubs/login", authLimiter);
app.use("/api/clubs/platform/login", authLimiter);
app.use("/api/clubs/signup", authLimiter);
app.use("/api/members/login", authLimiter);

// 5. Health & Readiness Probes (Zero-Auth, Uncached)
app.get(["/healthz", "/api/healthz"], (_req, res) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate",
  );
  return res.status(200).json({
    ok: true,
    service: "zephyr-backend",
    status: "live",
  });
});

app.get(["/readyz", "/api/readyz"], (_req, res) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate",
  );

  const isDbConnected = Boolean(
    mongoose.connection && mongoose.connection.readyState === 1,
  );

  let isConfigValid = false;
  let paymentConfigStatus = null;
  try {
    const validated = validateEnv({ isTest: process.env.NODE_ENV === "test", silent: true });
    isConfigValid = true;
    if (validated?.payment) {
      paymentConfigStatus = {
        provider: validated.payment.provider,
        mode: validated.payment.mode,
        configured: validated.payment.configured,
        webhookConfigured: validated.payment.webhookConfigured,
        reconciliationEnabled: validated.payment.reconciliationEnabled,
      };
    }
  } catch (_err) {
    isConfigValid = false;
  }

  const checks = {
    database: isDbConnected ? "connected" : "disconnected",
    configuration: isConfigValid ? "valid" : "invalid",
  };
  const notificationHealth = notificationOutboxWorker.getWorkerHealth();

  const isReady = isDbConnected && isConfigValid;

  return res.status(isReady ? 200 : 503).json({
    ok: isReady,
    service: "zephyr-backend",
    status: isReady ? "ready" : "not_ready",
    checks,
    notifications: {
      mode: notificationHealth.driver === "mongodb" ? "durable" : "memory",
      enabled: notificationHealth.enabled,
      polling: notificationHealth.polling,
      shuttingDown: notificationHealth.shuttingDown,
      activeJobs: notificationHealth.activeJobs,
    },
    ...(paymentConfigStatus ? { payment: paymentConfigStatus } : {}),
  });
});

// 6. Mount Routes
app.use("/api/auth", authRoutes);
app.use("/api/clubs", clubRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/members", memberRoutes);
app.use("/api/registrations", registrationRoutes);
app.use("/api/site-config", siteConfigRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api", paymentRoutes);
app.use("/api", notificationRoutes);

// Base Routes
app.get("/", (_req, res) => res.send("Zephyr PR tracker API running"));
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// 404 Handler for unmapped API routes (Express 4 compatible mount path)
app.use("/api", (_req, _res, next) => {
  next(new NotFoundError("Requested API endpoint not found"));
});

// Centralized Safe Error Handling Middleware
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

export async function connectDB() {
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (!process.env.MONGO_URI) {
    throw new Error("Missing MONGO_URI environment variable");
  }
  await mongoose.connect(process.env.MONGO_URI);
  return mongoose.connection;
}

export const connectToDatabase = connectDB;
export { app };
export default app;

const isMainModule = process.argv[1]
  ? pathToFileURL(process.argv[1]).href === import.meta.url
  : false;

if (isMainModule) {
  try {
    validateEnv();
  } catch (err) {
    process.exit(1);
  }

  connectDB()
    .then(() => {
      getAuthSecret();
      paymentReconciliationService.startScheduler();
      webhookWorker.startPolling();
      notificationOutboxWorker.startPolling();
      const httpServer = app.listen(PORT, () =>
        console.log(`Server running on port ${PORT}`),
      );

      let shuttingDown = false;
      const gracefulShutdown = async (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`Received ${signal}; shutting down workers and HTTP server...`);
        paymentReconciliationService.stopScheduler();
        webhookWorker.stopPolling();
        await notificationOutboxWorker.shutdown({ drainTimeoutMs: 5000 });
        await new Promise((resolve) => httpServer.close(resolve));
        await mongoose.connection.close(false).catch(() => {});
        process.exit(0);
      };

      process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
      process.on("SIGINT", () => void gracefulShutdown("SIGINT"));
    })
    .catch((err) => {
      console.error("Mongo connection error:", err.message);
      process.exit(1);
    });
}
