import registrationRepository from "../../repositories/registration.repository.js";
import {
  toTrimmedString,
  isValidCloudinaryPublicId,
  isValidCloudinaryImageUrl,
} from "../../validators/registration.validators.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors.js";
import { canReviewRegistration, getReviewerCode } from "../../policies/registration.policy.js";
import { statusEmitter } from "../../utils/statusEmitter.js";
import { isCloudinaryConfigured } from "../../config/cloudinary.js";
import { registrationUploadService } from "./registration-upload.service.js";
import { emailService } from "../email/email.service.js";
import { notificationQueue } from "../email/notification-queue.service.js";
import {
  hashRegistrationAccessToken,
  issueParticipantSessionToken,
  issueRegistrationAccessToken,
  issueStreamToken,
  verifyRegistrationAccess,
} from "../../utils/registration-access.js";
import {
  duplicateDetectionService,
  normalizeEmail,
  normalizePhone,
  normalizeUtr,
} from "./duplicate-detection.service.js";
import {
  getEventRegistrationRejectionReason,
  isEventRegistrationOpen,
} from "../../utils/event-lifecycle.js";

function requireRegistrationAccess(registration, credential, options = {}) {
  const result = verifyRegistrationAccess(registration, credential, options);
  if (!result.ok) {
    // Do not reveal whether an ID belongs to a real registration.
    throw new NotFoundError("Registration not found");
  }
  return result;
}

export const registrationService = {
  async createRegistration(body) {
    const {
      studentName,
      studentEmail,
      studentPhone,
      college,
      amount,
      utr,
      eventSlug,
      clubSlug,
      referralCode,
      paymentScreenshot,
      paymentScreenshotPublicId,
      paymentMethod,
      paymentMode,
    } = body;

    if (!clubSlug) {
      throw new AppError("Club identifier is required", 400);
    }

    const club = await registrationRepository.findClubBySlug(clubSlug);
    if (!club) {
      throw new NotFoundError("Club not found");
    }

    const normalizedEventSlug = toTrimmedString(eventSlug);
    if (!normalizedEventSlug) {
      throw new AppError("Event selection is required", 400, "EVENT_REQUIRED");
    }

    const event = await registrationRepository.findEventBySlugAndClub(
      normalizedEventSlug,
      club._id,
    );
    if (!event) {
      throw new NotFoundError("Event not found for this club");
    }

    // Re-check lifecycle and expiration immediately before processing registration
    const rejectionReason = getEventRegistrationRejectionReason(event);
    if (rejectionReason) {
      throw new AppError(
        rejectionReason.error,
        rejectionReason.statusCode,
        rejectionReason.code,
      );
    }

    let isWaitlistSubmission = false;
    if (event.capacity !== null && event.capacity !== undefined) {
      const approvedCount =
        typeof event.approvedCount === "number"
          ? event.approvedCount
          : await registrationRepository.countApprovedRegistrationsForEvent(
              event._id,
            );
      if (approvedCount >= event.capacity) {
        if (event.waitlistEnabled === false || body.joinWaitlist === false) {
          throw new AppError("Event capacity has been reached", 400, "EVENT_FULL");
        }
        isWaitlistSubmission = true;
      }
    }

    let validCode = null;
    if (referralCode) {
      const member = await registrationRepository.findPRMemberByCodeAndClub(
        referralCode,
        event.club,
      );
      if (member) validCode = member.code;
    }

    const screenshotUrl = toTrimmedString(paymentScreenshot);
    const screenshotPublicId = toTrimmedString(paymentScreenshotPublicId);
    const requestedGatewayMode =
      String(paymentMethod || paymentMode || "").trim().toLowerCase() === "razorpay";
    const isFreeEvent = Number(event.fee || 0) <= 0;

    if (!isWaitlistSubmission && !requestedGatewayMode) {
      if (!screenshotUrl || !screenshotPublicId) {
        throw new AppError(
          "Payment screenshot URL and public ID are required",
          400,
        );
      }

      if (!isValidCloudinaryPublicId(screenshotPublicId)) {
        throw new AppError("Invalid payment screenshot public ID", 400);
      }

      if (!isValidCloudinaryImageUrl(screenshotUrl, screenshotPublicId)) {
        throw new AppError("Invalid payment screenshot URL", 400);
      }

      if (isCloudinaryConfigured() && process.env.NODE_ENV !== "test") {
        await registrationUploadService.verifyUploadedAsset({
          publicId: screenshotPublicId,
          secureUrl: screenshotUrl,
        });
      }
    } else if (screenshotUrl || screenshotPublicId) {
      if (!screenshotUrl || !screenshotPublicId) {
        throw new AppError(
          "Both payment screenshot URL and public ID are required when attaching payment proof",
          400,
        );
      }
      if (!isValidCloudinaryPublicId(screenshotPublicId)) {
        throw new AppError("Invalid payment screenshot public ID", 400);
      }
      if (!isValidCloudinaryImageUrl(screenshotUrl, screenshotPublicId)) {
        throw new AppError("Invalid payment screenshot URL", 400);
      }
      if (isCloudinaryConfigured() && process.env.NODE_ENV !== "test") {
        await registrationUploadService.verifyUploadedAsset({
          publicId: screenshotPublicId,
          secureUrl: screenshotUrl,
        });
      }
    }

    try {
      const { rawToken, tokenHash } = issueRegistrationAccessToken();
      const normEmail = normalizeEmail(studentEmail);
      const normPhone = normalizePhone(studentPhone);
      const normUtr = normalizeUtr(utr);

      // Evaluate duplicate & suspicion signals without blocking registration ingestion
      const detectionResult = await duplicateDetectionService.detectSuspiciousSignals(
        {
          studentName,
          studentEmail,
          studentPhone,
          college,
          utr,
          paymentScreenshotPublicId: screenshotPublicId,
        },
        {
          eventId: event._id,
          clubId: event.club,
        }
      );

      const suspicionFlags = {
        isSuspicious: detectionResult.isSuspicious,
        signals: detectionResult.signals,
        resolution: {
          status: "pending",
          resolvedBy: null,
          resolvedAt: null,
          notes: null,
          linkedRegistrationId: null,
        },
      };

      const initialStatus = isWaitlistSubmission ? "waitlisted" : "pending";
      const waitlistedAt = isWaitlistSubmission ? new Date() : null;
      const baseNote = isWaitlistSubmission
        ? "Added to waitlist (event at capacity)"
        : "Initial submission";
      const initialHistory = [
        {
          action: isWaitlistSubmission ? "waitlisted" : "submitted",
          status: initialStatus,
          performedBy: "contributor",
          note: detectionResult.isSuspicious
            ? `${baseNote} (flagged: ${detectionResult.signals.map((s) => s.signal).join(", ")})`
            : baseNote,
          timestamp: new Date(),
        },
      ];

      const computedAmount = requestedGatewayMode
        ? Number(event.fee || 0)
        : amount
          ? Number(amount)
          : 0;
      const initialPaymentState = isFreeEvent
        ? "not_required"
        : requestedGatewayMode || isWaitlistSubmission
          ? screenshotUrl
            ? "manual_review"
            : "pending"
          : "manual_review";

      const registration = await registrationRepository.createRegistration({
        studentName,
        studentEmail,
        studentPhone,
        normalizedEmail: normEmail,
        normalizedPhone: normPhone,
        college,
        amount: computedAmount,
        utr: toTrimmedString(utr),
        normalizedUtr: normUtr,
        event: event._id,
        club: event.club,
        referralCode: validCode,
        paymentScreenshot: screenshotUrl,
        paymentScreenshotPublicId: screenshotPublicId,
        paymentState: initialPaymentState,
        accessTokenHash: tokenHash,
        accessTokenIssuedAt: new Date(),
        accessTokenVersion: 1,
        accessTokenRevokedAt: null,
        status: initialStatus,
        waitlistedAt,
        suspicionFlags,
        history: initialHistory,
      });

      let waitlistPosition = null;
      if (isWaitlistSubmission) {
        await registrationRepository.incrementEventWaitlist(event._id);
        waitlistPosition = await registrationRepository.getWaitlistPosition(
          event._id,
          registration,
        );
      }

      // Dispatch asynchronous confirmation email non-blockingly
      notificationQueue.trackDispatch(() =>
        emailService
          .sendRegistrationSubmitted(registration, event, club, { accessToken: rawToken })
          .catch((emailErr) => {
            console.error(
              "Non-blocking email dispatch failed for registration submission:",
              emailErr?.message || emailErr,
            );
          }),
      );

      // Return the raw token once. Never persist or log it.
      return {
        id: registration._id,
        status: registration.status,
        paymentState: registration.paymentState,
        waitlisted: isWaitlistSubmission,
        waitlistPosition,
        accessToken: rawToken,
      };
    } catch (err) {
      if (err.code === 11000) {
        try {
          const existing =
            await registrationRepository.findRegistrationByEventAndEmail(
              event._id,
              studentEmail,
            );

          throw new ConflictError("You already registered for this event", {
            registrationId: existing?._id || null,
            status: existing?.status || null,
          });
        } catch (lookupErr) {
          if (lookupErr instanceof ConflictError) throw lookupErr;
          throw new ConflictError("You already registered for this event");
        }
      }
      throw err;
    }
  },

  async resubmitRegistration(id, body, accessToken) {
    const reg = await registrationRepository.findRegistrationById(id, { selectAccessToken: true });
    if (!reg) {
      throw new NotFoundError("Registration not found");
    }
    requireRegistrationAccess(reg, accessToken);

    if (reg.status !== "needs_correction") {
      throw new AppError(
        `Cannot resubmit registration in '${reg.status}' status. Resubmission is only allowed when status is 'needs_correction'.`,
        400,
      );
    }

    const {
      studentName,
      studentPhone,
      college,
      amount,
      utr,
      paymentScreenshot,
      paymentScreenshotPublicId,
    } = body;

    let screenshotUrl = reg.paymentScreenshot;
    let screenshotPublicId = reg.paymentScreenshotPublicId;

    if (paymentScreenshot || paymentScreenshotPublicId) {
      screenshotUrl =
        toTrimmedString(paymentScreenshot) || reg.paymentScreenshot;
      screenshotPublicId =
        toTrimmedString(paymentScreenshotPublicId) ||
        reg.paymentScreenshotPublicId;

      if (!screenshotUrl || !screenshotPublicId) {
        throw new AppError(
          "Payment screenshot URL and public ID are required when updating screenshot",
          400,
        );
      }

      if (!isValidCloudinaryPublicId(screenshotPublicId)) {
        throw new AppError("Invalid payment screenshot public ID", 400);
      }

      if (!isValidCloudinaryImageUrl(screenshotUrl, screenshotPublicId)) {
        throw new AppError("Invalid payment screenshot URL", 400);
      }

      if (isCloudinaryConfigured()) {
        await registrationUploadService.verifyUploadedAsset({
          publicId: screenshotPublicId,
          secureUrl: screenshotUrl,
        });
      }
    }

    if (Number(reg.event?.fee || 0) > 0 && !screenshotUrl) {
      throw new AppError(
        "Payment screenshot proof is required to complete your registration",
        400,
      );
    }

    const changes = {};
    if (studentName && studentName !== reg.studentName) {
      changes.studentName = { from: reg.studentName, to: studentName };
      reg.studentName = studentName;
    }
    if (studentPhone !== undefined && studentPhone !== reg.studentPhone) {
      changes.studentPhone = { from: reg.studentPhone, to: studentPhone };
      reg.studentPhone = studentPhone;
      reg.normalizedPhone = normalizePhone(studentPhone);
    }
    if (college !== undefined && college !== reg.college) {
      changes.college = { from: reg.college, to: college };
      reg.college = college;
    }
    if (amount !== undefined && Number(amount) !== reg.amount) {
      changes.amount = { from: reg.amount, to: Number(amount) };
      reg.amount = Number(amount);
    }
    if (utr !== undefined && toTrimmedString(utr) !== reg.utr) {
      changes.utr = { from: reg.utr, to: toTrimmedString(utr) };
      reg.utr = toTrimmedString(utr);
      reg.normalizedUtr = normalizeUtr(utr);
    }
    if (screenshotUrl !== reg.paymentScreenshot) {
      changes.paymentScreenshot = { from: "previous", to: "updated" };
      reg.paymentScreenshot = screenshotUrl;
      reg.paymentScreenshotPublicId = screenshotPublicId;
    }

    reg.status = "resubmitted";
    reg.resubmittedAt = new Date();

    if (!Array.isArray(reg.history)) {
      reg.history = [];
    }

    reg.history.push({
      action: "resubmitted",
      status: "resubmitted",
      performedBy: "contributor",
      note: "Resubmitted corrected details for review",
      changes: Object.keys(changes).length > 0 ? changes : null,
      timestamp: new Date(),
    });

    await reg.save();

    const responseData = {
      id: reg._id,
      status: reg.status,
      regNo: reg.regNo || null,
      studentName: reg.studentName,
      studentEmail: reg.studentEmail,
      studentPhone: reg.studentPhone,
      college: reg.college,
      amount: reg.amount,
      utr: reg.utr,
      paymentScreenshot: reg.paymentScreenshot,
      paymentState: reg.paymentState || "pending",
      paymentId: reg.paymentId || null,
      paidAt: reg.paidAt || null,
      correctionNote: reg.correctionNote,
      lastCorrectionRequestedAt: reg.lastCorrectionRequestedAt,
      resubmittedAt: reg.resubmittedAt,
      history: reg.history,
      createdAt: reg.createdAt,
      event: reg.event,
      club: reg.club,
    };

    statusEmitter.emitStatusUpdate(id, responseData);

    // Dispatch payment proof resubmission notification non-blockingly
    notificationQueue.trackDispatch(async () => {
      try {
        let eventDoc = reg.event;
        let clubDoc = reg.club;
        if (eventDoc && !eventDoc.name) {
          eventDoc = await registrationRepository.findEventById(eventDoc).catch(() => null);
        }
        if (clubDoc && !clubDoc.name) {
          clubDoc = await registrationRepository.findClubById(clubDoc).catch(() => null);
        }
        await emailService.sendPaymentProofUploaded(reg, eventDoc, clubDoc);
      } catch (emailErr) {
        console.error("Non-blocking email dispatch failed for payment proof resubmission:", emailErr?.message || emailErr);
      }
    });

    return {
      ok: true,
      message: "Registration resubmitted successfully for review",
      data: responseData,
    };
  },

  async checkDuplicate({ clubSlug, eventSlug, studentEmail }) {
    if (!clubSlug || !eventSlug || !studentEmail) {
      throw new AppError(
        "clubSlug, eventSlug, and studentEmail are required",
        400,
      );
    }

    const club = await registrationRepository.findClubBySlug(clubSlug);
    if (!club) {
      throw new NotFoundError("Club not found");
    }

    const event = await registrationRepository.findEventBySlugAndClub(
      eventSlug,
      club._id,
    );
    if (!event) {
      throw new NotFoundError("Event not found");
    }

    const existing =
      await registrationRepository.findRegistrationByEventAndEmail(
        event._id,
        studentEmail,
      );

    const isOpen = isEventRegistrationOpen(event);

    if (existing) {
      return {
        exists: true,
        status: existing.status,
        regNo: existing.regNo || null,
        isRegistrationOpen: isOpen,
      };
    }

    return { exists: false, isRegistrationOpen: isOpen };
  },

  async lookupRegistrations({ studentEmail, clubSlug, accessToken }) {
    if (!studentEmail) {
      throw new AppError("Student email is required", 400);
    }
    if (!accessToken) {
      throw new AppError("Registration access token is required", 401);
    }

    const filter = {
      studentEmail: String(studentEmail).trim().toLowerCase(),
      accessTokenHash: hashRegistrationAccessToken(accessToken),
      accessTokenRevokedAt: null,
    };

    if (clubSlug) {
      const club = await registrationRepository.findClubBySlug(clubSlug);
      if (club) {
        filter.club = club._id;
      }
    }

    const registrations =
      await registrationRepository.findRegistrationsByFilter(filter);

    return {
      registrations: registrations.map((r) => ({
        id: r._id,
        regNo: r.regNo || null,
        status: r.status,
        studentName: r.studentName,
        studentEmail: r.studentEmail,
        studentPhone: r.studentPhone,
        college: r.college,
        amount: r.amount,
        utr: r.utr || "",
        paymentScreenshot: r.paymentScreenshot,
        paymentState: r.paymentState || "pending",
        paymentId: r.paymentId || null,
        paidAt: r.paidAt || null,
        createdAt: r.createdAt,
        rejectionReason: r.rejectionReason,
        correctionNote: r.correctionNote,
        lastCorrectionRequestedAt: r.lastCorrectionRequestedAt,
        resubmittedAt: r.resubmittedAt,
        history: r.history || [],
        event: r.event,
        club: r.club,
      })),
    };
  },

  async getRegistrationById(id, accessToken) {
    const reg = await registrationRepository.findRegistrationById(id, { selectAccessToken: true });
    if (!reg) {
      throw new NotFoundError("Not found");
    }
    requireRegistrationAccess(reg, accessToken);

    const waitlistPosition =
      reg.status === "waitlisted"
        ? await registrationRepository.getWaitlistPosition(reg.event?._id || reg.event, reg)
        : null;

    return {
      id: reg._id,
      status: reg.status,
      rejectionReason: reg.rejectionReason,
      correctionNote: reg.correctionNote,
      lastCorrectionRequestedAt: reg.lastCorrectionRequestedAt,
      resubmittedAt: reg.resubmittedAt,
      waitlistedAt: reg.waitlistedAt || null,
      promotedAt: reg.promotedAt || null,
      cancelledAt: reg.cancelledAt || null,
      cancellationReason: reg.cancellationReason || null,
      waitlistPosition,
      history: reg.history || [],
      regNo: reg.regNo,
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
    };
  },

  async exchangeStatusSession(id, credential) {
    const reg = await registrationRepository.findRegistrationById(id, { selectAccessToken: true });
    requireRegistrationAccess(reg, credential);

    const clubId = reg.club?._id || reg.club?.id || reg.club || "";
    const tokenVersion = Number(reg.accessTokenVersion || 1);
    const session = issueParticipantSessionToken({
      registrationId: reg._id,
      clubId,
      tokenVersion,
    });
    const stream = issueStreamToken({
      registrationId: reg._id,
      clubId,
      tokenVersion,
    });

    return {
      ok: true,
      registrationId: String(reg._id),
      ...session,
      streamToken: stream.streamToken,
      streamExpiresAt: stream.expiresAt,
      streamExpiresInSeconds: stream.expiresInSeconds,
    };
  },

  async createStreamToken(id, credential) {
    const reg = await registrationRepository.findRegistrationById(id, { selectAccessToken: true });
    requireRegistrationAccess(reg, credential);

    const clubId = reg.club?._id || reg.club?.id || reg.club || "";
    const tokenVersion = Number(reg.accessTokenVersion || 1);
    const stream = issueStreamToken({
      registrationId: reg._id,
      clubId,
      tokenVersion,
    });

    return {
      ok: true,
      registrationId: String(reg._id),
      ...stream,
    };
  },

  async rotateAccessToken(id, { credential = null, auth = null, reason = "" } = {}) {
    const reg = await registrationRepository.findRegistrationById(id, { selectAccessToken: true });
    if (!reg) {
      throw new NotFoundError("Registration not found");
    }

    const isAuthorizedAdmin =
      auth && (auth.role === "platform_admin" || canReviewRegistration(auth, reg));
    const isAuthorizedParticipant = verifyRegistrationAccess(reg, credential).ok;

    if (!isAuthorizedAdmin && !isAuthorizedParticipant) {
      if (auth) {
        throw new ForbiddenError("You do not have permission to rotate this registration token");
      }
      throw new NotFoundError("Registration not found");
    }

    const { rawToken, tokenHash } = issueRegistrationAccessToken();
    const nextVersion = Number(reg.accessTokenVersion || 1) + 1;
    const actor = isAuthorizedAdmin
      ? getReviewerCode(auth) || auth.clubSlug || "ADMIN"
      : "PARTICIPANT";
    const trimmedReason = typeof reason === "string" ? reason.trim().slice(0, 200) : "";

    reg.accessTokenHash = tokenHash;
    reg.accessTokenIssuedAt = new Date();
    reg.accessTokenVersion = nextVersion;
    reg.accessTokenRevokedAt = null;
    if (!Array.isArray(reg.history)) reg.history = [];
    reg.history.push({
      action: "access_token_rotated",
      status: reg.status,
      performedBy: actor,
      note: trimmedReason || "Participant access token rotated",
      timestamp: new Date(),
    });
    await reg.save();

    const clubId = reg.club?._id || reg.club?.id || reg.club || "";
    const session = issueParticipantSessionToken({
      registrationId: reg._id,
      clubId,
      tokenVersion: nextVersion,
    });

    return {
      ok: true,
      registrationId: String(reg._id),
      accessToken: rawToken,
      tokenVersion: nextVersion,
      ...session,
    };
  },

  async revokeAccessToken(id, { credential = null, auth = null, reason = "" } = {}) {
    const reg = await registrationRepository.findRegistrationById(id, { selectAccessToken: true });
    if (!reg) {
      throw new NotFoundError("Registration not found");
    }

    const isAuthorizedAdmin =
      auth && (auth.role === "platform_admin" || canReviewRegistration(auth, reg));
    const isAuthorizedParticipant = verifyRegistrationAccess(reg, credential).ok;

    if (!isAuthorizedAdmin && !isAuthorizedParticipant) {
      if (auth) {
        throw new ForbiddenError("You do not have permission to revoke this registration token");
      }
      throw new NotFoundError("Registration not found");
    }

    const nextVersion = Number(reg.accessTokenVersion || 1) + 1;
    const actor = isAuthorizedAdmin
      ? getReviewerCode(auth) || auth.clubSlug || "ADMIN"
      : "PARTICIPANT";
    const trimmedReason = typeof reason === "string" ? reason.trim().slice(0, 200) : "";

    reg.accessTokenRevokedAt = new Date();
    reg.accessTokenVersion = nextVersion;
    if (!Array.isArray(reg.history)) reg.history = [];
    reg.history.push({
      action: "access_token_revoked",
      status: reg.status,
      performedBy: actor,
      note: trimmedReason || "Participant access token revoked",
      timestamp: new Date(),
    });
    await reg.save();

    return {
      ok: true,
      revoked: true,
      registrationId: String(reg._id),
      tokenVersion: nextVersion,
    };
  },

  async streamRegistrationStatus(id, req, res, credential) {
    const reg = await registrationRepository.findRegistrationById(id, { selectAccessToken: true });
    requireRegistrationAccess(reg, credential);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    try {

      const waitlistPosition =
        reg.status === "waitlisted"
          ? await registrationRepository.getWaitlistPosition(reg.event?._id || reg.event, reg)
          : null;

      const payload = {
        id: reg._id,
        status: reg.status,
        rejectionReason: reg.rejectionReason,
        correctionNote: reg.correctionNote,
        lastCorrectionRequestedAt: reg.lastCorrectionRequestedAt,
        resubmittedAt: reg.resubmittedAt,
        waitlistedAt: reg.waitlistedAt || null,
        promotedAt: reg.promotedAt || null,
        cancelledAt: reg.cancelledAt || null,
        cancellationReason: reg.cancellationReason || null,
        waitlistPosition,
        history: reg.history || [],
        regNo: reg.regNo,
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
      };

      res.write(`event: status\ndata: ${JSON.stringify(payload)}\n\n`);

      if (["approved", "rejected", "cancelled"].includes(reg.status)) {
        return res.end();
      }

      const unsubscribe = statusEmitter.subscribe(id, (updatedData) => {
        res.write(`event: status\ndata: ${JSON.stringify(updatedData)}\n\n`);
        if (["approved", "rejected", "cancelled"].includes(updatedData.status)) {
          unsubscribe();
          res.end();
        }
      });

      const heartbeat = setInterval(() => {
        res.write(": keepalive\n\n");
      }, 15000);

      req.on("close", () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    } catch (err) {
      res.write(
        `event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`,
      );
      res.end();
    }
  },
};

export default registrationService;
