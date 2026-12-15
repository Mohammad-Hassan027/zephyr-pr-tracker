import registrationService from "../services/registrations/registration.service.js";
import registrationReviewService from "../services/registrations/registration-review.service.js";
import {
  PARTICIPANT_SESSION_COOKIE,
  extractRegistrationCredential,
  getParticipantSessionCookieOptions,
  isLegacyQueryTokenAllowed,
} from "../utils/registration-access.js";

function markLegacyQueryDeprecationIfUsed(res, credential) {
  if (credential?.usedLegacyQueryToken) {
    res.setHeader("X-Deprecated-Auth", "registration-query-token");
  }
}

export async function createRegistration(req, res, next) {
  try {
    const result = await registrationService.createRegistration(req.body);
    return res.status(201).json(result);
  } catch (err) {
    if (err.statusCode === 409 || err.code === 11000) {
      return res.status(409).json({
        error: err.message || "You already registered for this event",
        code: err.code === 11000 ? "CONFLICT_ERROR" : (err.code || "CONFLICT_ERROR"),
        registrationId: err.details?.registrationId || null,
        status: err.details?.status || null,
      });
    }
    return next(err);
  }
}

export async function resubmitRegistration(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowQueryToken: false,
    });
    const result = await registrationService.resubmitRegistration(
      req.params.id,
      req.body,
      credential,
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function checkDuplicate(req, res, next) {
  try {
    const result = await registrationService.checkDuplicate(req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function lookupRegistrations(req, res, next) {
  try {
    const result = await registrationService.lookupRegistrations({
      ...req.body,
      accessToken:
        req.get("x-registration-token") ||
        req.get("x-registration-access-token"),
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getRegistrationById(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowQueryToken: isLegacyQueryTokenAllowed(),
    });
    markLegacyQueryDeprecationIfUsed(res, credential);
    const result = await registrationService.getRegistrationById(
      req.params.id,
      credential,
    );
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function exchangeRegistrationSession(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowQueryToken: false,
      allowBodyToken: true,
    });
    const result = await registrationService.exchangeStatusSession(
      req.params.id,
      credential,
    );
    res.setHeader("Cache-Control", "no-store");
    res.cookie(
      PARTICIPANT_SESSION_COOKIE,
      result.sessionToken,
      getParticipantSessionCookieOptions(result.expiresInSeconds),
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function clearRegistrationSession(_req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.clearCookie(PARTICIPANT_SESSION_COOKIE, { path: "/" });
  return res.status(200).json({ ok: true });
}

export async function createStreamToken(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowQueryToken: false,
    });
    const result = await registrationService.createStreamToken(
      req.params.id,
      credential,
    );
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function rotateRegistrationAccessToken(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowQueryToken: false,
    });
    const result = await registrationService.rotateAccessToken(req.params.id, {
      credential,
      auth: req.auth || null,
      reason: req.body?.reason,
    });
    res.setHeader("Cache-Control", "no-store");
    // Only update browser participant cookie if the caller was NOT solely an admin
    if (!req.auth && result.sessionToken) {
      res.cookie(
        PARTICIPANT_SESSION_COOKIE,
        result.sessionToken,
        getParticipantSessionCookieOptions(result.expiresInSeconds),
      );
    }
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function revokeRegistrationAccessToken(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowQueryToken: false,
    });
    const result = await registrationService.revokeAccessToken(req.params.id, {
      credential,
      auth: req.auth || null,
      reason: req.body?.reason,
    });
    res.setHeader("Cache-Control", "no-store");
    if (!req.auth) {
      res.clearCookie(PARTICIPANT_SESSION_COOKIE, { path: "/" });
    }
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function streamRegistrationStatus(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowStreamToken: true,
      allowQueryToken: isLegacyQueryTokenAllowed(),
    });
    markLegacyQueryDeprecationIfUsed(res, credential);
    return await registrationService.streamRegistrationStatus(
      req.params.id,
      req,
      res,
      credential,
    );
  } catch (err) {
    return next(err);
  }
}

export async function cancelMyRegistration(req, res, next) {
  try {
    const credential = extractRegistrationCredential(req, {
      allowQueryToken: isLegacyQueryTokenAllowed(),
    });
    markLegacyQueryDeprecationIfUsed(res, credential);
    const result = await registrationReviewService.cancelRegistration({
      id: req.params.id,
      reason: req.body?.reason,
      accessToken: credential,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export default {
  createRegistration,
  resubmitRegistration,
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
};
