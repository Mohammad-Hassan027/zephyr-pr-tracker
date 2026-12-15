import registrationRepository from "../../repositories/registration.repository.js";
import { canReviewRegistration, getReviewerCode } from "../../policies/registration.policy.js";
import { withTransaction } from "../../utils/transaction.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors.js";
import { statusEmitter } from "../../utils/statusEmitter.js";
import cloudinary, { isCloudinaryConfigured } from "../../config/cloudinary.js";
import { emailService } from "../email/email.service.js";
import { notificationQueue } from "../email/notification-queue.service.js";
import { normalizeUtr } from "./duplicate-detection.service.js";
import { isValidRegistrationAccessToken } from "../../utils/registration-access.js";

const REVIEWABLE_STATUSES = [
  "pending",
  "resubmitted",
  "under_review",
  "needs_correction",
  "waitlisted",
];

/**
 * Builds capacity info snapshot for API responses and status emitter payloads.
 * Returns null-safe defaults when the event has no capacity set.
 */
function buildCapacitySnapshot(event) {
  if (!event) return null;
  const capacity = event.capacity ?? null;
  const approvedCount = event.approvedCount ?? 0;
  const waitlistedCount = event.waitlistedCount ?? 0;
  const remaining = capacity === null ? null : Math.max(0, capacity - approvedCount);
  return {
    capacity,
    approvedCount,
    waitlistedCount,
    remaining,
    isFull: capacity !== null && approvedCount >= capacity,
  };
}

function buildStatusPayload(reg, extra = {}) {
  return {
    id: reg._id,
    regNo: reg.regNo || null,
    status: reg.status,
    rejectionReason: reg.rejectionReason || null,
    correctionNote: reg.correctionNote || null,
    lastCorrectionRequestedAt: reg.lastCorrectionRequestedAt || null,
    resubmittedAt: reg.resubmittedAt || null,
    waitlistedAt: reg.waitlistedAt || null,
    promotedAt: reg.promotedAt || null,
    cancelledAt: reg.cancelledAt || null,
    cancellationReason: reg.cancellationReason || null,
    studentName: reg.studentName,
    studentEmail: reg.studentEmail,
    studentPhone: reg.studentPhone,
    college: reg.college,
    amount: reg.amount,
    utr: reg.utr || "",
    paymentScreenshot: reg.paymentScreenshot,
    paymentState: reg.paymentState || "pending",
    paymentId: reg.paymentId || null,
    paidAt: reg.paidAt || null,
    createdAt: reg.createdAt,
    event: reg.event,
    club: reg.club,
    reviewedBy: reg.reviewedBy || null,
    history: reg.history || [],
    ...extra,
  };
}

function dispatchPromotionNotifications(promotedRegistrations = []) {
  return notificationQueue.trackDispatch(async () => {
    for (const promoted of promotedRegistrations) {
      statusEmitter.emitStatusUpdate(String(promoted.id), promoted);
      try {
        let eventDoc = promoted.event;
        let clubDoc = eventDoc?.club || promoted.club;
        if (eventDoc && !eventDoc.name) {
          eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
        }
        if (clubDoc && !clubDoc.name) {
          clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
        }
        await emailService.sendWaitlistPromotion(promoted, eventDoc, clubDoc);
      } catch (emailErr) {
        console.error(
          "Non-blocking email dispatch failed for waitlist promotion:",
          emailErr?.message || emailErr,
        );
      }
    }
  });
}

export const registrationReviewService = {
  async requestCorrection({ id, note, auth }) {
    const trimmedNote = typeof note === "string" ? note.trim() : "";
    if (!trimmedNote) {
      throw new AppError("Correction note is required explaining what must be fixed", 400);
    }

    const result = await withTransaction(async (session) => {
      const reg = await registrationRepository.findRegistrationById(id, {
        populate: true,
        session,
      });

      if (!reg) {
        throw new NotFoundError("Registration not found");
      }

      if (!canReviewRegistration(auth, reg)) {
        throw new ForbiddenError("You cannot review this registration");
      }

      if (reg.status === "approved") {
        throw new ConflictError("Cannot request correction on an approved registration");
      }

      const reviewerCode = getReviewerCode(auth);

      reg.status = "needs_correction";
      reg.correctionNote = trimmedNote;
      reg.lastCorrectionRequestedAt = new Date();
      reg.reviewedBy = reviewerCode;

      if (!Array.isArray(reg.history)) {
        reg.history = [];
      }

      reg.history.push({
        action: "requested_correction",
        status: "needs_correction",
        performedBy: reviewerCode,
        note: trimmedNote,
        timestamp: new Date(),
      });

      await reg.save({ session });

      return {
        id: reg._id,
        status: reg.status,
        correctionNote: reg.correctionNote,
        lastCorrectionRequestedAt: reg.lastCorrectionRequestedAt,
        studentName: reg.studentName,
        studentEmail: reg.studentEmail,
        studentPhone: reg.studentPhone,
        college: reg.college,
        amount: reg.amount,
        createdAt: reg.createdAt,
        event: reg.event,
        club: reg.club,
        reviewedBy: reg.reviewedBy,
        history: reg.history,
      };
    });

    statusEmitter.emitStatusUpdate(id, result);

    // Dispatch correction requested email non-blockingly
    notificationQueue.trackDispatch(async () => {
      try {
        let eventDoc = result.event;
        let clubDoc = result.club || eventDoc?.club;
        if (eventDoc && !eventDoc.name) {
          eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
        }
        if (clubDoc && !clubDoc.name) {
          clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
        }
        await emailService.sendCorrectionRequested(result, eventDoc, clubDoc, trimmedNote);
      } catch (emailErr) {
        console.error("Non-blocking email dispatch failed for correction request:", emailErr?.message || emailErr);
      }
    });

    return {
      ok: true,
      message: "Correction requested successfully",
      data: result,
    };
  },

  async approveRegistration({ id, auth }) {
    const result = await withTransaction(async (session) => {
      const reg = await registrationRepository.findRegistrationById(id, {
        populate: true,
        session,
      });

      if (!reg) {
        throw new NotFoundError("Registration not found");
      }

      if (!canReviewRegistration(auth, reg)) {
        throw new ForbiddenError("You cannot review this registration");
      }

      // --- Idempotency: already approved — return early without modifying capacity ---
      if (reg.status === "approved") {
        const capacitySnapshot = buildCapacitySnapshot(reg.event);
        return {
          id: reg._id,
          regNo: reg.regNo,
          status: reg.status,
          studentName: reg.studentName,
          studentEmail: reg.studentEmail,
          studentPhone: reg.studentPhone,
          college: reg.college,
          amount: reg.amount,
          createdAt: reg.createdAt,
          event: reg.event,
          reviewedBy: reg.reviewedBy,
          history: reg.history,
          capacitySnapshot,
          _alreadyApproved: true,
        };
      }

      if (!REVIEWABLE_STATUSES.includes(reg.status)) {
        throw new ConflictError(`Registration has already been finalized (${reg.status})`);
      }

      if (["refunded", "disputed"].includes(reg.paymentState)) {
        throw new ConflictError(
          `Cannot approve registration with '${reg.paymentState}' payment state`,
          { code: "PAYMENT_REFUNDED_OR_DISPUTED" },
        );
      }

      if (reg.paymentId && reg.paymentState !== "paid" && !reg.paymentScreenshot) {
        throw new ConflictError(
          "Cannot approve online-payment registration before payment is captured and verified",
          { code: "PAYMENT_NOT_CAPTURED" },
        );
      }

      // --- Duplicate transaction ID (UTR) approval defense ---
      const cleanUtr = (reg.normalizedUtr || (reg.utr ? normalizeUtr(reg.utr) : "")).trim().toUpperCase();
      if (cleanUtr && cleanUtr.length >= 4) {
        const existingApproved = await registrationRepository.findApprovedRegistrationByUtr(cleanUtr, reg._id, session);
        if (existingApproved) {
          throw new ConflictError(
            `Cannot approve registration: Payment transaction ID (UTR) '${reg.utr}' has already been approved on registration ${existingApproved.regNo || existingApproved._id}`,
            {
              code: "DUPLICATE_TRANSACTION_APPROVED",
              duplicateRegistrationId: existingApproved._id,
              duplicateRegNo: existingApproved.regNo,
            }
          );
        }
      }

      // --- Atomic capacity reservation ---
      // Uses a single conditional findOneAndUpdate (same pattern as Counter.js).
      // The filter passes only when: capacity is null OR approvedCount < capacity.
      // If the event has a capacity set and is full, findOneAndUpdate returns null.
      const eventId = reg.event?._id || reg.event;
      if (eventId) {
        const event = await registrationRepository.findEventById(eventId, session);
        if (event) {
          // Attempt atomic reservation — null returned only if event capacity is exceeded
          const reserved = await registrationRepository.reserveEventCapacity(eventId, session);
          if (!reserved) {
            const info = await registrationRepository.getEventCapacityInfo(eventId);
            throw new ConflictError(
              `This event has reached its maximum registration capacity of ${event.capacity} attendees`,
              {
                code: "EVENT_FULL",
                capacity: info?.capacity ?? event.capacity,
                approvedCount: info?.approvedCount ?? event.approvedCount,
                remaining: 0,
              }
            );
          }
          // reserved is the updated event — use it for the response snapshot
          reg._reservedEvent = reserved;
        }
      }

      const regNo = reg.regNo || (await registrationRepository.getNextRegistrationSequence(session));
      const reviewerCode = getReviewerCode(auth);
      const wasWaitlisted = reg.status === "waitlisted";

      reg.regNo = regNo;
      reg.status = "approved";
      reg.reviewedBy = reviewerCode;
      if (wasWaitlisted) {
        reg.promotedAt = new Date();
      }

      if (!Array.isArray(reg.history)) {
        reg.history = [];
      }

      reg.history.push({
        action: wasWaitlisted ? "waitlist_promoted" : "approved",
        status: "approved",
        performedBy: reviewerCode,
        note: wasWaitlisted ? "Promoted from waitlist and approved" : null,
        timestamp: new Date(),
      });

      await reg.save({ session });

      if (wasWaitlisted && eventId) {
        const decremented = await registrationRepository.decrementEventWaitlist(eventId, session);
        if (decremented && reg._reservedEvent) {
          reg._reservedEvent.waitlistedCount = decremented.waitlistedCount;
        }
      }

      const capacitySnapshot = buildCapacitySnapshot(reg._reservedEvent || reg.event);

      return {
        id: reg._id,
        regNo: reg.regNo,
        status: reg.status,
        studentName: reg.studentName,
        studentEmail: reg.studentEmail,
        studentPhone: reg.studentPhone,
        college: reg.college,
        amount: reg.amount,
        createdAt: reg.createdAt,
        event: reg.event,
        club: reg.club,
        reviewedBy: reg.reviewedBy,
        history: reg.history,
        capacitySnapshot,
      };
    });

    statusEmitter.emitStatusUpdate(id, result);

    // Dispatch approval confirmation and capacity alerts non-blockingly
    if (!result._alreadyApproved) {
      notificationQueue.trackDispatch(async () => {
        try {
          let eventDoc = result.event;
          let clubDoc = result.club || eventDoc?.club;
          if (eventDoc && !eventDoc.name) {
            eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
          }
          if (clubDoc && !clubDoc.name) {
            clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
          }
          await emailService.sendRegistrationApproved(result, eventDoc, clubDoc);

          // Capacity alert checks for organizers (prefer caller email + club contact email)
          const snap = result.capacitySnapshot;
          const adminRecipients = Array.from(
            new Set([auth?.email, clubDoc?.email].filter(Boolean)),
          );
          if (snap && typeof snap.capacity === "number" && snap.capacity > 0 && adminRecipients.length > 0) {
            if (snap.isFull) {
              await emailService.sendEventClosed(eventDoc, clubDoc, snap, adminRecipients);
            } else if (snap.approvedCount >= Math.ceil(snap.capacity * 0.8)) {
              await emailService.sendEventCapacityNearlyFull(eventDoc, clubDoc, snap, adminRecipients);
            }
          }
        } catch (emailErr) {
          console.error("Non-blocking email dispatch failed for registration approval:", emailErr?.message || emailErr);
        }
      });
    }

    return {
      ok: true,
      message: "Registration approved successfully",
      data: result,
      regNo: result.regNo,
      capacitySnapshot: result.capacitySnapshot,
    };
  },

  async rejectRegistration({ id, reason, auth }) {
    let publicIdToClean = null;

    const result = await withTransaction(async (session) => {
      const reg = await registrationRepository.findRegistrationById(id, {
        populate: true,
        session,
      });
      if (!reg) throw new NotFoundError("Registration not found");

      if (!canReviewRegistration(auth, reg)) {
        throw new ForbiddenError("You cannot review this registration");
      }

      const wasApproved = reg.status === "approved";
      const wasWaitlisted = reg.status === "waitlisted";

      if (!REVIEWABLE_STATUSES.includes(reg.status) && !wasApproved) {
        throw new ConflictError(`Registration has already been finalized (${reg.status})`);
      }

      const reviewerCode = getReviewerCode(auth);

      reg.status = "rejected";
      reg.reviewedBy = reviewerCode;
      reg.rejectionReason = reason || "Payment could not be verified";

      if (!Array.isArray(reg.history)) {
        reg.history = [];
      }

      reg.history.push({
        action: "rejected",
        status: "rejected",
        performedBy: reviewerCode,
        note: reg.rejectionReason,
        timestamp: new Date(),
      });

      await reg.save({ session });

      const eventId = reg.event?._id || reg.event;
      let promotedRegistrations = [];

      if (wasWaitlisted && eventId) {
        await registrationRepository.decrementEventWaitlist(eventId, session);
      }

      // --- Capacity release & waitlist promotion: if the registration was previously approved, release the slot ---
      if (wasApproved && eventId) {
        // releaseEventCapacity is idempotent: will not go below 0
        await registrationRepository.releaseEventCapacity(eventId, session);
        promotedRegistrations = await this.promoteWaitlistSlots(eventId, {
          maxPromotions: 1,
          session,
          performedBy: reviewerCode || "WAITLIST_AUTO",
        });
      }

      publicIdToClean = reg.paymentScreenshotPublicId || null;

      return {
        id: reg._id,
        status: reg.status,
        rejectionReason: reg.rejectionReason,
        studentName: reg.studentName,
        studentEmail: reg.studentEmail,
        event: reg.event,
        club: reg.club,
        history: reg.history,
        paymentScreenshotPublicId: reg.paymentScreenshotPublicId,
        promotedRegistrations,
      };
    });

    if (publicIdToClean && isCloudinaryConfigured()) {
      try {
        cloudinary.uploader.destroy(publicIdToClean).catch(() => {});
      } catch (err) {}
    }

    statusEmitter.emitStatusUpdate(id, result);
    if (result.promotedRegistrations?.length) {
      dispatchPromotionNotifications(result.promotedRegistrations);
    }

    // Dispatch rejection email non-blockingly
    notificationQueue.trackDispatch(async () => {
      try {
        let eventDoc = result.event;
        let clubDoc = result.club || eventDoc?.club;
        if (eventDoc && !eventDoc.name) {
          eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
        }
        if (clubDoc && !clubDoc.name) {
          clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
        }
        await emailService.sendRegistrationRejected(result, eventDoc, clubDoc, reason);
      } catch (emailErr) {
        console.error("Non-blocking email dispatch failed for registration rejection:", emailErr?.message || emailErr);
      }
    });

    return {
      ok: true,
      message: "Registration rejected",
      status: result.status,
      promotedCount: result.promotedRegistrations?.length || 0,
      promotedRegistrations: (result.promotedRegistrations || []).map((p) => ({
        id: p.id,
        studentName: p.studentName,
        studentEmail: p.studentEmail,
        status: p.status,
        regNo: p.regNo || null,
      })),
    };
  },

  async bulkApproveRegistrations({ ids, auth }) {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new AppError("ids must be a non-empty array", 400);
    }

    const results = [];
    const errors = [];
    const batchApprovedUtrs = new Set();

    await withTransaction(async (session) => {
      for (const id of ids) {
        try {
          const reg = await registrationRepository.findRegistrationById(id, {
            populate: true,
            session,
          });

          if (!reg) {
            errors.push({ id, error: "Registration not found" });
            continue;
          }

          if (!canReviewRegistration(auth, reg)) {
            errors.push({ id, error: "Unauthorized to review this registration" });
            continue;
          }

          // Idempotency: skip already-approved without double-counting
          if (reg.status === "approved") {
            results.push({
              id: reg._id,
              regNo: reg.regNo,
              status: reg.status,
              studentName: reg.studentName,
              studentEmail: reg.studentEmail,
              event: reg.event,
              reviewedBy: reg.reviewedBy,
              _alreadyApproved: true,
            });
            continue;
          }

          if (!REVIEWABLE_STATUSES.includes(reg.status)) {
            errors.push({ id, error: `Already finalized (${reg.status})` });
            continue;
          }

          if (["refunded", "disputed"].includes(reg.paymentState)) {
            errors.push({
              id,
              error: `Cannot approve registration with '${reg.paymentState}' payment state`,
              code: "PAYMENT_REFUNDED_OR_DISPUTED",
            });
            continue;
          }

          if (reg.paymentId && reg.paymentState !== "paid" && !reg.paymentScreenshot) {
            errors.push({
              id,
              error: "Online payment has not been captured and verified yet",
              code: "PAYMENT_NOT_CAPTURED",
            });
            continue;
          }

          // Duplicate transaction ID (UTR) approval defense
          const cleanUtr = (reg.normalizedUtr || (reg.utr ? normalizeUtr(reg.utr) : "")).trim().toUpperCase();
          if (cleanUtr && cleanUtr.length >= 4) {
            if (batchApprovedUtrs.has(cleanUtr)) {
              errors.push({
                id,
                error: `Duplicate payment transaction ID (UTR) '${reg.utr}' appears multiple times in this batch`,
                code: "DUPLICATE_TRANSACTION_APPROVED",
              });
              continue;
            }

            const existingApproved = await registrationRepository.findApprovedRegistrationByUtr(cleanUtr, reg._id, session);
            if (existingApproved) {
              errors.push({
                id,
                error: `Payment transaction ID (UTR) '${reg.utr}' already approved on registration ${existingApproved.regNo || existingApproved._id}`,
                code: "DUPLICATE_TRANSACTION_APPROVED",
                duplicateRegistrationId: existingApproved._id,
              });
              continue;
            }
          }

          // Atomic per-item capacity reservation
          const eventId = reg.event?._id || reg.event;
          if (eventId) {
            const event = await registrationRepository.findEventById(eventId, session);
            if (event) {
              const reserved = await registrationRepository.reserveEventCapacity(eventId, session);
              if (!reserved) {
                errors.push({
                  id,
                  error: "Event capacity reached",
                  code: "EVENT_FULL",
                  capacity: event.capacity,
                });
                continue;
              }
            }
          }

          const regNo = reg.regNo || (await registrationRepository.getNextRegistrationSequence(session));
          const reviewerCode = getReviewerCode(auth);
          const wasWaitlisted = reg.status === "waitlisted";

          reg.regNo = regNo;
          reg.status = "approved";
          reg.reviewedBy = reviewerCode;
          if (wasWaitlisted) {
            reg.promotedAt = new Date();
          }

          if (!Array.isArray(reg.history)) {
            reg.history = [];
          }

          reg.history.push({
            action: wasWaitlisted ? "waitlist_promoted" : "approved",
            status: "approved",
            performedBy: reviewerCode,
            note: wasWaitlisted ? "Promoted from waitlist and approved" : null,
            timestamp: new Date(),
          });

          await reg.save({ session });
          if (wasWaitlisted && eventId) {
            await registrationRepository.decrementEventWaitlist(eventId, session);
          }
          if (cleanUtr) batchApprovedUtrs.add(cleanUtr);

          results.push({
            id: reg._id,
            regNo: reg.regNo,
            status: reg.status,
            studentName: reg.studentName,
            studentEmail: reg.studentEmail,
            studentPhone: reg.studentPhone,
            college: reg.college,
            amount: reg.amount,
            createdAt: reg.createdAt,
            event: reg.event,
            club: reg.club,
            reviewedBy: reg.reviewedBy,
            history: reg.history,
          });
        } catch (itemErr) {
          errors.push({ id, error: itemErr.message });
        }
      }
    });

    const capacityCheckedEvents = new Map();
    for (const item of results) {
      statusEmitter.emitStatusUpdate(item.id, item);
      if (item._alreadyApproved) continue;

      const evId = item.event?._id ? String(item.event._id) : item.event ? String(item.event) : null;
      if (evId && !capacityCheckedEvents.has(evId)) {
        capacityCheckedEvents.set(evId, item.event);
      }

      // Dispatch bulk approval email non-blockingly
      notificationQueue.trackDispatch(async () => {
        try {
          let eventDoc = item.event;
          let clubDoc = item.club || eventDoc?.club;
          if (eventDoc && !eventDoc.name) {
            eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
          }
          if (clubDoc && !clubDoc.name) {
            clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
          }
          await emailService.sendRegistrationApproved(item, eventDoc, clubDoc);
        } catch (emailErr) {
          console.error("Non-blocking bulk approval email dispatch failed:", emailErr?.message || emailErr);
        }
      });
    }

    if (capacityCheckedEvents.size > 0) {
      notificationQueue.trackDispatch(async () => {
        for (const [evId] of capacityCheckedEvents.entries()) {
          try {
            const eventDoc = await registrationRepository.findEventById(evId);
            if (!eventDoc || typeof eventDoc.capacity !== "number" || eventDoc.capacity <= 0) {
              continue;
            }
            const snap = buildCapacitySnapshot(eventDoc);
            const clubDoc = eventDoc.club
              ? await registrationRepository.findClubById(eventDoc.club).catch(() => null)
              : null;
            const adminRecipients = Array.from(
              new Set([auth?.email, clubDoc?.email].filter(Boolean)),
            );
            if (adminRecipients.length === 0) continue;

            if (snap.isFull) {
              await emailService.sendEventClosed(eventDoc, clubDoc, snap, adminRecipients);
            } else if (snap.approvedCount >= Math.ceil(snap.capacity * 0.8)) {
              await emailService.sendEventCapacityNearlyFull(eventDoc, clubDoc, snap, adminRecipients);
            }
          } catch (emailErr) {
            console.error("Non-blocking bulk capacity alert failed:", emailErr?.message || emailErr);
          }
        }
      });
    }

    return {
      ok: true,
      processed: results.length,
      failed: errors.length,
      results,
      errors,
    };
  },

  async bulkRejectRegistrations({ ids, reason, auth }) {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new AppError("ids must be a non-empty array", 400);
    }

    const rejectionReason = reason || "Payment could not be verified";
    const results = [];
    const errors = [];
    const publicIdsToClean = [];
    const promotedRegistrations = [];

    await withTransaction(async (session) => {
      for (const id of ids) {
        try {
          const reg = await registrationRepository.findRegistrationById(id, {
            populate: true,
            session,
          });

          if (!reg) {
            errors.push({ id, error: "Registration not found" });
            continue;
          }

          if (!canReviewRegistration(auth, reg)) {
            errors.push({ id, error: "Unauthorized to review this registration" });
            continue;
          }

          const wasApproved = reg.status === "approved";
          const wasWaitlisted = reg.status === "waitlisted";

          if (!REVIEWABLE_STATUSES.includes(reg.status) && !wasApproved) {
            errors.push({ id, error: `Already finalized (${reg.status})` });
            continue;
          }

          const reviewerCode = getReviewerCode(auth);

          reg.status = "rejected";
          reg.reviewedBy = reviewerCode;
          reg.rejectionReason = rejectionReason;

          if (!Array.isArray(reg.history)) {
            reg.history = [];
          }

          reg.history.push({
            action: "rejected",
            status: "rejected",
            performedBy: reviewerCode,
            note: rejectionReason,
            timestamp: new Date(),
          });

          await reg.save({ session });

          const eventId = reg.event?._id || reg.event;
          if (wasWaitlisted && eventId) {
            await registrationRepository.decrementEventWaitlist(eventId, session);
          }

          // Release capacity if the registration was previously approved and promote next waitlisted
          if (wasApproved && eventId) {
            await registrationRepository.releaseEventCapacity(eventId, session);
            const promoted = await this.promoteWaitlistSlots(eventId, {
              maxPromotions: 1,
              session,
              performedBy: reviewerCode || "WAITLIST_AUTO",
            });
            promotedRegistrations.push(...promoted);
          }

          if (reg.paymentScreenshotPublicId) {
            publicIdsToClean.push(reg.paymentScreenshotPublicId);
          }

          results.push({
            id: reg._id,
            status: reg.status,
            rejectionReason: reg.rejectionReason,
            studentName: reg.studentName,
            studentEmail: reg.studentEmail,
            event: reg.event,
            club: reg.club,
            history: reg.history,
          });
        } catch (itemErr) {
          errors.push({ id, error: itemErr.message });
        }
      }
    });

    if (isCloudinaryConfigured()) {
      for (const pubId of publicIdsToClean) {
        try {
          cloudinary.uploader.destroy(pubId).catch(() => {});
        } catch (err) {}
      }
    }

    if (promotedRegistrations.length > 0) {
      dispatchPromotionNotifications(promotedRegistrations);
    }

    for (const item of results) {
      statusEmitter.emitStatusUpdate(item.id, item);
      // Dispatch bulk rejection email non-blockingly
      notificationQueue.trackDispatch(async () => {
        try {
          let eventDoc = item.event;
          let clubDoc = item.club || eventDoc?.club;
          if (eventDoc && !eventDoc.name) {
            eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
          }
          if (clubDoc && !clubDoc.name) {
            clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
          }
          await emailService.sendRegistrationRejected(item, eventDoc, clubDoc, rejectionReason);
        } catch (emailErr) {
          console.error("Non-blocking bulk rejection email dispatch failed:", emailErr?.message || emailErr);
        }
      });
    }

    return {
      ok: true,
      processed: results.length,
      failed: errors.length,
      promotedCount: promotedRegistrations.length,
      results,
      errors,
    };
  },

  async promoteWaitlistSlots(eventId, { maxPromotions = 1, session = null, performedBy = "WAITLIST_AUTO" } = {}) {
    if (!eventId || maxPromotions <= 0) return [];
    const event = await registrationRepository.findEventById(eventId, session);
    if (!event || event.status !== "open") {
      return [];
    }

    if (
      event.capacity !== null &&
      event.capacity !== undefined &&
      event.approvedCount >= event.capacity
    ) {
      return [];
    }

    const available =
      event.capacity === null || event.capacity === undefined
        ? maxPromotions
        : Math.max(0, event.capacity - event.approvedCount);
    const limit = Math.min(maxPromotions, available);
    const promoted = [];

    for (let i = 0; i < limit; i++) {
      const candidate = await registrationRepository.findNextWaitlistedRegistration(eventId, session);
      if (!candidate) break;

      const requiresPaymentProof = Number(event.fee || 0) > 0 && !candidate.paymentScreenshot;

      if (!requiresPaymentProof) {
        const reserved = await registrationRepository.reserveEventCapacity(eventId, session);
        if (!reserved) break;

        const regNo = candidate.regNo || (await registrationRepository.getNextRegistrationSequence(session));
        candidate.regNo = regNo;
        candidate.status = "approved";
        candidate.promotedAt = new Date();
        candidate.reviewedBy = performedBy;

        if (!Array.isArray(candidate.history)) candidate.history = [];
        candidate.history.push({
          action: "waitlist_promoted",
          status: "approved",
          performedBy,
          note: "Promoted from waitlist and approved after seat opened",
          timestamp: new Date(),
        });

        await candidate.save({ session });
        await registrationRepository.decrementEventWaitlist(eventId, session);
      } else {
        const freshEvent = await registrationRepository.findEventById(eventId, session);
        if (
          freshEvent.capacity !== null &&
          freshEvent.capacity !== undefined &&
          freshEvent.approvedCount >= freshEvent.capacity
        ) {
          break;
        }

        candidate.status = "needs_correction";
        candidate.promotedAt = new Date();
        candidate.correctionNote =
          "You have been promoted from the waitlist! Please upload your UPI payment screenshot and UTR to confirm your seat.";
        candidate.lastCorrectionRequestedAt = new Date();
        candidate.reviewedBy = performedBy;

        if (!Array.isArray(candidate.history)) candidate.history = [];
        candidate.history.push({
          action: "waitlist_promoted",
          status: "needs_correction",
          performedBy,
          note: "Promoted from waitlist; awaiting payment proof submission",
          timestamp: new Date(),
        });

        await candidate.save({ session });
        await registrationRepository.decrementEventWaitlist(eventId, session);
      }

      const populatedCandidate = await registrationRepository.findRegistrationById(candidate._id, {
        populate: true,
        session,
      });
      promoted.push(buildStatusPayload(populatedCandidate || candidate));
    }

    return promoted;
  },

  async promoteWaitlistedRegistration({ id, auth }) {
    const result = await withTransaction(async (session) => {
      const reg = await registrationRepository.findRegistrationById(id, {
        populate: true,
        session,
      });

      if (!reg) {
        throw new NotFoundError("Registration not found");
      }

      if (!canReviewRegistration(auth, reg)) {
        throw new ForbiddenError("You cannot promote this registration");
      }

      if (reg.status !== "waitlisted") {
        throw new ConflictError(`Only waitlisted registrations can be promoted (current: ${reg.status})`);
      }

      const eventId = reg.event?._id || reg.event;
      const event = await registrationRepository.findEventById(eventId, session);
      if (!event) {
        throw new NotFoundError("Event not found");
      }

      const reviewerCode = getReviewerCode(auth);
      const requiresPaymentProof = Number(event.fee || 0) > 0 && !reg.paymentScreenshot;

      if (!requiresPaymentProof) {
        const reserved = await registrationRepository.reserveEventCapacity(eventId, session);
        if (!reserved) {
          const info = await registrationRepository.getEventCapacityInfo(eventId, session);
          throw new ConflictError(
            `This event has reached its maximum registration capacity of ${event.capacity} attendees`,
            {
              code: "EVENT_FULL",
              capacity: info?.capacity ?? event.capacity,
              approvedCount: info?.approvedCount ?? event.approvedCount,
              remaining: 0,
            },
          );
        }

        const regNo = reg.regNo || (await registrationRepository.getNextRegistrationSequence(session));
        reg.regNo = regNo;
        reg.status = "approved";
        reg.promotedAt = new Date();
        reg.reviewedBy = reviewerCode;

        if (!Array.isArray(reg.history)) reg.history = [];
        reg.history.push({
          action: "waitlist_promoted",
          status: "approved",
          performedBy: reviewerCode,
          note: "Manually promoted from waitlist by reviewer",
          timestamp: new Date(),
        });

        await reg.save({ session });
        await registrationRepository.decrementEventWaitlist(eventId, session);
      } else {
        if (
          event.capacity !== null &&
          event.capacity !== undefined &&
          event.approvedCount >= event.capacity
        ) {
          throw new ConflictError(
            `This event has reached its maximum registration capacity of ${event.capacity} attendees`,
            {
              code: "EVENT_FULL",
              capacity: event.capacity,
              approvedCount: event.approvedCount,
              remaining: 0,
            },
          );
        }

        reg.status = "needs_correction";
        reg.promotedAt = new Date();
        reg.correctionNote =
          "You have been promoted from the waitlist! Please upload your UPI payment screenshot and UTR to confirm your seat.";
        reg.lastCorrectionRequestedAt = new Date();
        reg.reviewedBy = reviewerCode;

        if (!Array.isArray(reg.history)) reg.history = [];
        reg.history.push({
          action: "waitlist_promoted",
          status: "needs_correction",
          performedBy: reviewerCode,
          note: "Promoted from waitlist by reviewer; awaiting payment proof submission",
          timestamp: new Date(),
        });

        await reg.save({ session });
        await registrationRepository.decrementEventWaitlist(eventId, session);
      }

      const refreshed = await registrationRepository.findRegistrationById(reg._id, {
        populate: true,
        session,
      });
      return buildStatusPayload(refreshed || reg);
    });

    await dispatchPromotionNotifications([result]);

    return {
      ok: true,
      message: "Waitlisted registration promoted successfully",
      data: result,
    };
  },

  async cancelRegistration({ id, reason, auth = null, accessToken = null }) {
    const trimmedReason = typeof reason === "string" ? reason.trim() : "";

    const result = await withTransaction(async (session) => {
      const reg = await registrationRepository.findRegistrationById(id, {
        populate: true,
        session,
        selectAccessToken: true,
      });

      if (!reg) {
        throw new NotFoundError("Registration not found");
      }

      const isAuthorizedReviewer = auth && canReviewRegistration(auth, reg);
      const isAuthorizedParticipant =
        Boolean(accessToken) &&
        (!reg.accessTokenHash || isValidRegistrationAccessToken(accessToken, reg.accessTokenHash));

      if (!isAuthorizedReviewer && !isAuthorizedParticipant) {
        if (auth) {
          throw new ForbiddenError("You cannot cancel this registration");
        }
        throw new NotFoundError("Registration not found");
      }

      if (["cancelled", "rejected"].includes(reg.status)) {
        throw new ConflictError(`Registration is already ${reg.status}`);
      }

      const wasApproved = reg.status === "approved";
      const wasWaitlisted = reg.status === "waitlisted";
      const actor = isAuthorizedReviewer ? getReviewerCode(auth) : "contributor";

      reg.status = "cancelled";
      reg.cancelledAt = new Date();
      reg.cancellationReason =
        trimmedReason ||
        (isAuthorizedReviewer ? "Cancelled by organizer" : "Cancelled by participant");
      if (isAuthorizedReviewer) {
        reg.reviewedBy = actor;
      }

      if (!Array.isArray(reg.history)) reg.history = [];
      reg.history.push({
        action: "cancelled",
        status: "cancelled",
        performedBy: actor,
        note: reg.cancellationReason,
        timestamp: new Date(),
      });

      await reg.save({ session });

      const eventId = reg.event?._id || reg.event;
      let promotedRegistrations = [];

      if (wasWaitlisted && eventId) {
        await registrationRepository.decrementEventWaitlist(eventId, session);
      }

      if (wasApproved && eventId) {
        await registrationRepository.releaseEventCapacity(eventId, session);
        promotedRegistrations = await this.promoteWaitlistSlots(eventId, {
          maxPromotions: 1,
          session,
          performedBy: isAuthorizedReviewer ? actor : "WAITLIST_AUTO",
        });
      }

      return {
        cancelled: buildStatusPayload(reg),
        promotedRegistrations,
      };
    });

    statusEmitter.emitStatusUpdate(id, result.cancelled);
    if (result.promotedRegistrations.length > 0) {
      dispatchPromotionNotifications(result.promotedRegistrations);
    }

    notificationQueue.trackDispatch(async () => {
      try {
        let eventDoc = result.cancelled.event;
        let clubDoc = result.cancelled.club || eventDoc?.club;
        if (eventDoc && !eventDoc.name) {
          eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
        }
        if (clubDoc && !clubDoc.name) {
          clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
        }
        await emailService.sendRegistrationCancelledOrRefunded(
          result.cancelled,
          eventDoc,
          clubDoc,
          result.cancelled.cancellationReason,
        );
      } catch (emailErr) {
        console.error(
          "Non-blocking email dispatch failed for registration cancellation:",
          emailErr?.message || emailErr,
        );
      }
    });

    return {
      ok: true,
      message: "Registration cancelled successfully",
      status: result.cancelled.status,
      data: result.cancelled,
      promotedCount: result.promotedRegistrations.length,
      promotedRegistrations: result.promotedRegistrations.map((p) => ({
        id: p.id,
        studentName: p.studentName,
        studentEmail: p.studentEmail,
        status: p.status,
        regNo: p.regNo || null,
      })),
    };
  },

  async notifyPromotedRegistrations(promotedRegistrations = []) {
    if (Array.isArray(promotedRegistrations) && promotedRegistrations.length > 0) {
      await dispatchPromotionNotifications(promotedRegistrations);
    }
  },

  async resolveDuplicateFlag({ id, action, notes, linkedRegistrationId, auth }) {
    const VALID_ACTIONS = ["confirm_duplicate", "mark_legitimate", "link", "ignore"];
    if (!VALID_ACTIONS.includes(action)) {
      throw new AppError(`Invalid action '${action}'. Must be one of: ${VALID_ACTIONS.join(", ")}`, 400);
    }

    const result = await withTransaction(async (session) => {
      const reg = await registrationRepository.findRegistrationById(id, {
        populate: true,
        session,
      });

      if (!reg) {
        throw new NotFoundError("Registration not found");
      }

      if (!canReviewRegistration(auth, reg)) {
        throw new ForbiddenError("You cannot review this registration");
      }

      const reviewerCode = getReviewerCode(auth);
      const trimmedNotes = typeof notes === "string" ? notes.trim() : "";

      let resolutionStatus = "pending";
      let isSuspicious = reg.suspicionFlags?.isSuspicious ?? false;
      let auditNote = "";

      if (action === "confirm_duplicate") {
        resolutionStatus = "confirmed_duplicate";
        isSuspicious = true;
        auditNote = `Confirmed duplicate flag${trimmedNotes ? `: ${trimmedNotes}` : ""}`;
      } else if (action === "mark_legitimate") {
        resolutionStatus = "marked_legitimate";
        isSuspicious = false;
        auditNote = `Marked registration as legitimate${trimmedNotes ? `: ${trimmedNotes}` : ""}`;
      } else if (action === "link") {
        if (!linkedRegistrationId) {
          throw new AppError("linkedRegistrationId is required when linking registrations", 400);
        }
        resolutionStatus = "linked";
        isSuspicious = true;
        auditNote = `Linked to primary registration ${linkedRegistrationId}${trimmedNotes ? `: ${trimmedNotes}` : ""}`;
      } else if (action === "ignore") {
        resolutionStatus = "ignored";
        isSuspicious = false;
        auditNote = `Ignored duplicate flag warning${trimmedNotes ? `: ${trimmedNotes}` : ""}`;
      }

      reg.suspicionFlags = {
        isSuspicious,
        signals: reg.suspicionFlags?.signals || [],
        resolution: {
          status: resolutionStatus,
          resolvedBy: reviewerCode,
          resolvedAt: new Date(),
          notes: trimmedNotes || null,
          linkedRegistrationId: linkedRegistrationId || null,
        },
      };

      if (!Array.isArray(reg.history)) {
        reg.history = [];
      }

      reg.history.push({
        action: "duplicate_flag_resolved",
        status: reg.status,
        performedBy: reviewerCode,
        note: auditNote,
        timestamp: new Date(),
      });

      await reg.save({ session });

      return {
        id: reg._id,
        status: reg.status,
        suspicionFlags: reg.suspicionFlags,
        history: reg.history,
      };
    });

    statusEmitter.emitStatusUpdate(id, result);

    return {
      ok: true,
      message: `Duplicate flag resolved as '${action}' successfully`,
      data: result,
    };
  },
};

export default registrationReviewService;
