import registrationReviewService from "../services/registrations/registration-review.service.js";

export async function approveRegistration(req, res, next) {
  try {
    const result = await registrationReviewService.approveRegistration({
      id: req.params.id,
      auth: req.auth,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function rejectRegistration(req, res, next) {
  try {
    const result = await registrationReviewService.rejectRegistration({
      id: req.params.id,
      reason: req.body?.reason,
      auth: req.auth,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function requestCorrection(req, res, next) {
  try {
    const note = req.body?.note || req.body?.correctionNote || req.body?.reason;
    const result = await registrationReviewService.requestCorrection({
      id: req.params.id,
      note,
      auth: req.auth,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function bulkApprove(req, res, next) {
  try {
    const result = await registrationReviewService.bulkApproveRegistrations({
      ids: req.body?.ids,
      auth: req.auth,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function bulkReject(req, res, next) {
  try {
    const result = await registrationReviewService.bulkRejectRegistrations({
      ids: req.body?.ids,
      reason: req.body?.reason,
      auth: req.auth,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function resolveDuplicate(req, res, next) {
  try {
    const result = await registrationReviewService.resolveDuplicateFlag({
      id: req.params.id,
      action: req.body?.action,
      notes: req.body?.notes,
      linkedRegistrationId: req.body?.linkedRegistrationId,
      auth: req.auth,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function cancelRegistrationByReviewer(req, res, next) {
  try {
    const result = await registrationReviewService.cancelRegistration({
      id: req.params.id,
      reason: req.body?.reason,
      auth: req.auth,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function promoteRegistration(req, res, next) {
  try {
    const result = await registrationReviewService.promoteWaitlistedRegistration({
      id: req.params.id,
      auth: req.auth,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export default {
  approveRegistration,
  rejectRegistration,
  requestCorrection,
  bulkApprove,
  bulkReject,
  resolveDuplicate,
  cancelRegistrationByReviewer,
  promoteRegistration,
};
