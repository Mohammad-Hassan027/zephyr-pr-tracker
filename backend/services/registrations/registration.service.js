import registrationRepository from "../../repositories/registration.repository.js";
import { toTrimmedString } from "../../validators/registration.validators.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors.js";
import { statusEmitter } from "../../utils/statusEmitter.js";
import { emailService } from "../email/email.service.js";
import { notificationQueue } from "../email/notification-queue.service.js";
import { withTransaction } from "../../utils/transaction.js";
import {
  canReviewRegistration,
  getReviewerCode,
} from "../../policies/registration.policy.js";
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
} from "./duplicate-detection.service.js";
import {
  approveRegistrationAtomically,
  dispatchRegistrationApproval,
} from "./registration-approval.service.js";
import {
  getEventRegistrationRejectionReason,
  getEventRegistrationStatus,
} from "../../utils/event-lifecycle.js";

function requireRegistrationAccess(registration, credential) {
  const result = verifyRegistrationAccess(registration, credential);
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
      eventSlug,
      clubSlug,
      referralCode,
      paymentMethod,
      participationType,
      teamName,
      teamMembers,
    } = body;

    const normalizedParticipationType =
      String(participationType || "").trim().toLowerCase() === "team"
        ? "team"
        : "individual";
    const normalizedTeamName =
      normalizedParticipationType === "team" ? toTrimmedString(teamName) : "";
    const normalizedTeamMembers =
      normalizedParticipationType === "team" && Array.isArray(teamMembers)
        ? teamMembers
            .slice(0, 10)
            .map((m) => ({
              name: toTrimmedString(m?.name),
              email: toTrimmedString(m?.email).toLowerCase(),
              phone: toTrimmedString(m?.phone),
              college: toTrimmedString(m?.college),
            }))
            .filter((m) => m.name || m.email)
        : [];

    if (!clubSlug) {
      throw new AppError("Club identifier is required", 400);
    }

    const club = await registrationRepository.findClubBySlug(clubSlug);
    if (!club) {
      throw new NotFoundError("Club not found");
    }
    if (
      club.status !== "approved" ||
      club.published === false ||
      club.archived === true
    ) {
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
    if (event.published === false || event.archived === true) {
      throw new NotFoundError("Event not found for this club");
    }

    // Re-check lifecycle, registration window, expiration, and capacity
    // immediately before processing registration.
    const rejectionReason = getEventRegistrationRejectionReason(event, new Date(), {
      joinWaitlist: body.joinWaitlist,
    });
    if (rejectionReason) {
      throw new AppError(
        rejectionReason.error,
        rejectionReason.statusCode,
        rejectionReason.code,
      );
    }

    const isFreeEvent = Number(event.fee || 0) <= 0;
    const requestedPaymentMethod = String(paymentMethod || "").trim().toLowerCase();
    if (!isFreeEvent && requestedPaymentMethod === "manual") {
      throw new AppError(
        "Manual payment is disabled. Use Razorpay Checkout.",
        400,
        "MANUAL_PAYMENT_DISABLED",
      );
    }
    if (!isFreeEvent && requestedPaymentMethod && requestedPaymentMethod !== "razorpay") {
      throw new AppError("Only Razorpay Checkout is supported for paid events", 400);
    }

    let validCode = null;
    if (referralCode) {
      const member = await registrationRepository.findPRMemberByCodeAndClub(
        referralCode,
        event.club,
      );
      if (member) validCode = member.code;
    }

    try {
      const { rawToken, tokenHash } = issueRegistrationAccessToken();
      const normEmail = normalizeEmail(studentEmail);
      const normPhone = normalizePhone(studentPhone);
      // Evaluate duplicate & suspicion signals without blocking registration ingestion
      const detectionResult = await duplicateDetectionService.detectSuspiciousSignals(
        {
          studentName,
          studentEmail,
          studentPhone,
          college,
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

      const creation = await withTransaction(async (session) => {
        // Re-read inside the transaction: never trust the caller's snapshot or
        // the frontend-provided availability state.
        const currentEvent = await registrationRepository.findEventById(
          event._id,
          session,
        );
        if (!currentEvent) {
          throw new NotFoundError("Event not found for this club");
        }
        const currentRejection = getEventRegistrationRejectionReason(
          currentEvent,
          new Date(),
          { joinWaitlist: body.joinWaitlist },
        );
        if (currentRejection) {
          throw new AppError(
            currentRejection.error,
            currentRejection.statusCode,
            currentRejection.code,
          );
        }

        let isWaitlisted = getEventRegistrationStatus(currentEvent).isFull;
        let status = "pending";
        let waitlistedAt = null;
        if (isWaitlisted) {
          status = "waitlisted";
          waitlistedAt = new Date();
        }

        const registration = await registrationRepository.createRegistration({
          studentName,
          studentEmail,
          studentPhone,
          normalizedEmail: normEmail,
          normalizedPhone: normPhone,
          college,
          participationType: normalizedParticipationType,
          teamName: normalizedTeamName,
          teamMembers: normalizedTeamMembers,
          amount: isFreeEvent ? 0 : Number(event.fee),
          event: event._id,
          club: event.club,
          referralCode: validCode,
          paymentState: isFreeEvent ? "not_required" : "pending",
          accessTokenHash: tokenHash,
          accessTokenIssuedAt: new Date(),
          accessTokenVersion: 1,
          accessTokenRevokedAt: null,
          status,
          waitlistedAt,
          suspicionFlags,
          history: [{
            action: isWaitlisted ? "waitlisted" : "submitted",
            status,
            performedBy: "contributor",
            note: isWaitlisted ? "Added to waitlist (event at capacity)" : "Initial submission",
            timestamp: new Date(),
          }],
        }, session);

        let reservedEvent = null;
        if (!isWaitlisted && isFreeEvent && !detectionResult.isSuspicious) {
          reservedEvent = await approveRegistrationAtomically(registration, session);
          if (!reservedEvent) {
            if (currentEvent.waitlistEnabled === false || body.joinWaitlist === false) {
              throw new AppError("Event capacity has been reached", 409, "EVENT_FULL");
            }
            registration.status = "waitlisted";
            registration.waitlistedAt = new Date();
            registration.history.push({
              action: "waitlisted",
              status: "waitlisted",
              performedBy: "system",
              note: "Added to waitlist after a concurrent capacity reservation",
              timestamp: new Date(),
            });
            await registration.save({ session });
            isWaitlisted = true;
          }
        }

        if (isWaitlisted) {
          await registrationRepository.incrementEventWaitlist(event._id, session);
        }
        const waitlistPosition = isWaitlisted
          ? await registrationRepository.getWaitlistPosition(event._id, registration, session)
          : null;
        return { registration, waitlistPosition, reservedEvent };
      });

      const registration = creation.registration;
      if (registration.status === "approved") {
        dispatchRegistrationApproval(registration, creation.reservedEvent, club);
      } else {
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
      }

      // Return the raw token once. Never persist or log it.
      return {
        id: registration._id,
        status: registration.status,
        paymentState: registration.paymentState,
        waitlisted: registration.status === "waitlisted",
        waitlistPosition: creation.waitlistPosition,
        accessToken: rawToken,
      };
    } catch (err) {
      if (err.code === 11000) {
        const keyPattern = err.keyPattern || {};
        const isParticipantDuplicate = Boolean(
          keyPattern.normalizedEmail || keyPattern.studentEmail,
        );
        if (!isParticipantDuplicate) throw err;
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

  async checkDuplicate({ clubSlug, eventSlug, studentEmail, auth = null }) {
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
    if (
      club.status !== "approved" ||
      club.published === false ||
      club.archived === true
    ) {
      throw new NotFoundError("Club not found");
    }

    const event = await registrationRepository.findEventBySlugAndClub(
      eventSlug,
      club._id,
    );
    if (!event) {
      throw new NotFoundError("Event not found");
    }
    if (event.published === false || event.archived === true) {
      throw new NotFoundError("Event not found");
    }

    const existing =
      await registrationRepository.findRegistrationByEventAndEmail(
        event._id,
        studentEmail,
      );

    const eventStatus = getEventRegistrationStatus(event);
    const isOpen = eventStatus.registrationStatus === "open";
    const isWaitlistAvailable =
      eventStatus.registrationStatus === "full" && eventStatus.waitlistEnabled;
    const canSeeDetails = Boolean(
      auth &&
        (auth.role === "platform_admin" ||
          (auth.clubId && String(auth.clubId) === String(club._id))),
    );

    if (existing) {
      return {
        exists: true,
        ...(canSeeDetails
          ? { status: existing.status, regNo: existing.regNo || null }
          : {}),
        isRegistrationOpen: isOpen || isWaitlistAvailable,
        isWaitlistAvailable,
        registrationStatus: eventStatus.registrationStatus,
      };
    }

    return {
      exists: false,
      isRegistrationOpen: isOpen || isWaitlistAvailable,
      isWaitlistAvailable,
      registrationStatus: eventStatus.registrationStatus,
    };
  },

  async lookupRegistrations({ studentEmail, clubSlug, accessToken }) {
    if (!studentEmail) {
      throw new AppError("Student email is required", 400);
    }
    if (!accessToken) {
      throw new AppError("Registration access token is required", 401);
    }

    const filter = {
      normalizedEmail: normalizeEmail(studentEmail),
      accessTokenHash: hashRegistrationAccessToken(accessToken),
      accessTokenRevokedAt: null,
    };

    if (clubSlug) {
      const club = await registrationRepository.findClubBySlug(clubSlug);
      if (!club) {
        throw new NotFoundError("Club not found");
      }
      filter.club = club._id;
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
        paymentState: r.paymentState || "pending",
        paymentId: r.paymentId || null,
        paidAt: r.paidAt || null,
        createdAt: r.createdAt,
        rejectionReason: r.rejectionReason,
        correctionNote: r.correctionNote,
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
      paymentState: reg.paymentState || "pending",
      isSuspicious: Boolean(reg.suspicionFlags?.isSuspicious),
      attendanceStatus: reg.attendanceStatus || "not_marked",
      checkedInAt: reg.checkedInAt || null,
      checkedInBy: reg.checkedInBy || null,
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
        paymentState: reg.paymentState || "pending",
        isSuspicious: Boolean(reg.suspicionFlags?.isSuspicious),
        attendanceStatus: reg.attendanceStatus || "not_marked",
        checkedInAt: reg.checkedInAt || null,
        checkedInBy: reg.checkedInBy || null,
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
