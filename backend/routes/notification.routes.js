import { Router } from "express";
import { requireClub } from "../utils/auth.js";
import { notificationOutboxWorker } from "../services/email/notification-outbox.service.js";

const router = Router();

// GET /api/admin/notifications/outbox - Tenant-isolated outbox health & safe item list
router.get("/admin/notifications/outbox", requireClub, async (req, res, next) => {
  try {
    const result = await notificationOutboxWorker.getAdminOutboxOverview({
      auth: req.auth,
      query: req.query,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/notifications/outbox/:id/retry - Manual retry for failed/dead-letter item
router.post("/admin/notifications/outbox/:id/retry", requireClub, async (req, res, next) => {
  try {
    const result = await notificationOutboxWorker.retryOutboxItem({
      id: req.params.id,
      auth: req.auth,
      reason: req.body?.reason,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;
