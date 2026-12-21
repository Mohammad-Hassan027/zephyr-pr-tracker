import { Router } from "express";
import { registrationLimiter, checkDuplicateLimiter } from "../middleware/security.js";
import { requireClub, requireClubOrPRMember } from "../utils/auth.js";
import { optionalAuthenticate } from "../middleware/authenticate.js";
import { validateRegistrationSubmission } from "../validators/registration.validators.js";

// Controllers
import {
  createRegistration,
  checkDuplicate,
  lookupRegistrations,
  getRegistrationById,
  exchangeRegistrationSession,
  clearRegistrationSession,
  createStreamToken,
  rotateRegistrationAccessToken,
  revokeRegistrationAccessToken,
  streamRegistrationStatus,
  cancelMyRegistration,
} from "../controllers/registration.controller.js";
import {
  approveRegistration,
  rejectRegistration,
  bulkApprove,
  bulkReject,
  resolveDuplicate,
  cancelRegistrationByReviewer,
  promoteRegistration,
} from "../controllers/registration-review.controller.js";
import {
  getPendingQueue,
  getStatsSummary,
  getLeaderboard,
  getMemberStats,
  getAuditLog,
} from "../controllers/registration-stats.controller.js";
import {
  checkCapacityConsistency,
  reconcileCapacityCounters,
} from "../controllers/registration-capacity.controller.js";
import {
  exportRegistrations,
  exportAuditLog,
} from "../controllers/registration-export.controller.js";
import {
  getEntryPass,
  verifyCheckIn,
  confirmCheckIn,
  lookupAttendees,
} from "../controllers/registration-checkin.controller.js";

const router = Router();

// Gate Check-in Endpoints (Admin & PR Staff)
router.post("/check-in/verify", requireClubOrPRMember, verifyCheckIn);
router.post("/check-in/confirm", requireClubOrPRMember, confirmCheckIn);
router.get("/check-in/lookup", requireClubOrPRMember, lookupAttendees);

// Public Registration Submissions & Lookups
router.post("/", registrationLimiter, validateRegistrationSubmission, createRegistration);
router.post("/check-duplicate", checkDuplicateLimiter, optionalAuthenticate, checkDuplicate);
router.post("/lookup", lookupRegistrations);
router.post("/:id/cancel", cancelMyRegistration);

// Admin & PR Member Statistics, Queues, Audit & Export
router.get("/export", requireClubOrPRMember, exportRegistrations);
router.get("/queue/pending", requireClubOrPRMember, getPendingQueue);
router.get("/stats/summary", requireClub, getStatsSummary);
router.get("/stats/leaderboard", requireClub, getLeaderboard);
router.get("/stats/member", requireClubOrPRMember, getMemberStats);
router.get("/audit", requireClub, getAuditLog);
router.get("/audit/export", requireClub, exportAuditLog);

// Admin Capacity Monitoring & Counter Reconciliation
router.get("/capacity/check", requireClub, checkCapacityConsistency);
router.post("/capacity/reconcile", requireClub, reconcileCapacityCounters);

// Single Registration Session, Token Lifecycle, Streaming & Entry Pass
router.post("/:id/session", exchangeRegistrationSession);
router.post("/:id/session/logout", clearRegistrationSession);
router.post("/:id/stream-token", createStreamToken);
router.post("/:id/token/rotate", optionalAuthenticate, rotateRegistrationAccessToken);
router.post("/:id/token/revoke", optionalAuthenticate, revokeRegistrationAccessToken);
router.get("/:id/entry-pass", getEntryPass);
router.get("/:id/stream", streamRegistrationStatus);
router.get("/:id", getRegistrationById);

// Bulk Review Operations
router.post("/bulk-approve", requireClubOrPRMember, bulkApprove);
router.post("/bulk-reject", requireClubOrPRMember, bulkReject);

// Individual Review Operations
router.patch("/:id/approve", requireClubOrPRMember, approveRegistration);
router.patch("/:id/reject", requireClubOrPRMember, rejectRegistration);
router.patch("/:id/cancel", requireClubOrPRMember, cancelRegistrationByReviewer);
router.patch("/:id/promote", requireClubOrPRMember, promoteRegistration);
router.post("/:id/promote", requireClubOrPRMember, promoteRegistration);
router.patch("/:id/resolve-duplicate", requireClubOrPRMember, resolveDuplicate);

export default router;
