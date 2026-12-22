import registrationExportService from "../services/registrations/registration-export.service.js";
import { ForbiddenError } from "../utils/errors.js";

function setCsvDownloadHeaders(res, filename) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

/**
 * Controller for streaming registration data exports.
 */
const PR_RESTRICTED_EXPORT_TYPES = new Set([
  "audit",
  "referral_performance",
  "payment_reconciliation",
]);

export async function exportRegistrations(req, res, next) {
  try {
    const exportType = String(req.query.type || "all").trim().toLowerCase();

    // Enforce role restrictions BEFORE any CSV headers are written, otherwise a
    // mid-stream 403 cannot be represented as an HTTP error.
    if (
      req.auth?.role === "pr" &&
      PR_RESTRICTED_EXPORT_TYPES.has(exportType)
    ) {
      throw new ForbiddenError("PR members cannot export this report");
    }

    const dateStr = new Date().toISOString().split("T")[0];
    const filename = `zephyr-export-${exportType}-${dateStr}.csv`;

    if (exportType === "audit") {
      if (!req.auth || (req.auth.role !== "club" && req.auth.role !== "admin")) {
        throw new ForbiddenError("Club admin access required for audit export");
      }
      setCsvDownloadHeaders(res, filename);
      return await registrationExportService.streamAuditEventsCsv({
        auth: req.auth,
        query: req.query,
        res,
      });
    }

    setCsvDownloadHeaders(res, filename);

    if (exportType === "referral_performance") {
      return await registrationExportService.streamReferralPerformanceCsv({
        auth: req.auth,
        query: req.query,
        res,
      });
    }

    if (exportType === "payment_reconciliation") {
      return await registrationExportService.streamPaymentReconciliationCsv({
        auth: req.auth,
        query: req.query,
        res,
      });
    }

    return await registrationExportService.streamRegistrationsCsv({
      auth: req.auth,
      query: req.query,
      res,
      exportType,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Dedicated controller for streaming flattened workflow audit CSV exports.
 */
export async function exportAuditLog(req, res, next) {
  try {
    if (!req.auth || (req.auth.role !== "club" && req.auth.role !== "admin")) {
      throw new ForbiddenError("Club admin access required for audit export");
    }
    const dateStr = new Date().toISOString().split("T")[0];
    setCsvDownloadHeaders(res, `zephyr-audit-log-${dateStr}.csv`);
    return await registrationExportService.streamAuditEventsCsv({
      auth: req.auth,
      query: req.query,
      res,
    });
  } catch (err) {
    return next(err);
  }
}

export default {
  exportRegistrations,
  exportAuditLog,
};
