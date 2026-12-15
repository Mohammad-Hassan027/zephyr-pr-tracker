/**
 * Pure frontend helpers for the flattened Admin Workflow Audit Log.
 * Kept framework-agnostic so both audit/page.tsx and Node tests can execute it.
 */

const AUDIT_ACTION_CONFIG = {
  submitted: {
    label: "Submitted",
    badgeClass:
      "inline-flex items-center rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700",
    group: "workflow",
  },
  waitlisted: {
    label: "Waitlisted",
    badgeClass:
      "inline-flex items-center rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-700",
    group: "workflow",
  },
  waitlist_promoted: {
    label: "Waitlist Promoted",
    badgeClass:
      "inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700",
    group: "workflow",
  },
  requested_correction: {
    label: "Correction Requested",
    badgeClass:
      "inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800",
    group: "workflow",
  },
  resubmitted: {
    label: "Resubmitted",
    badgeClass:
      "inline-flex items-center rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700",
    group: "workflow",
  },
  approved: {
    label: "Approved",
    badgeClass:
      "inline-flex items-center rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800",
    group: "workflow",
  },
  rejected: {
    label: "Rejected",
    badgeClass:
      "inline-flex items-center rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700",
    group: "workflow",
  },
  cancelled: {
    label: "Cancelled",
    badgeClass:
      "inline-flex items-center rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700",
    group: "workflow",
  },
  duplicate_flag_resolved: {
    label: "Duplicate Resolved",
    badgeClass:
      "inline-flex items-center rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-800",
    group: "workflow",
  },
  check_in: {
    label: "Check-In",
    badgeClass:
      "inline-flex items-center rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-800",
    group: "workflow",
  },
  check_in_override: {
    label: "Check-In Override",
    badgeClass:
      "inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900",
    group: "workflow",
  },
  payment_order_created: {
    label: "Payment Order Created",
    badgeClass:
      "inline-flex items-center rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700",
    group: "payment",
  },
  payment_authorized: {
    label: "Payment Authorized",
    badgeClass:
      "inline-flex items-center rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-800",
    group: "payment",
  },
  payment_captured: {
    label: "Payment Captured",
    badgeClass:
      "inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700",
    group: "payment",
  },
  payment_failed: {
    label: "Payment Failed",
    badgeClass:
      "inline-flex items-center rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700",
    group: "payment",
  },
  payment_refunded: {
    label: "Payment Refunded",
    badgeClass:
      "inline-flex items-center rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800",
    group: "payment",
  },
  payment_partially_refunded: {
    label: "Partial Refund",
    badgeClass:
      "inline-flex items-center rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800",
    group: "payment",
  },
  payment_disputed: {
    label: "Payment Disputed",
    badgeClass:
      "inline-flex items-center rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-800",
    group: "payment",
  },
  payment_reconciliation_required: {
    label: "Reconciliation Required",
    badgeClass:
      "inline-flex items-center rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-800",
    group: "payment",
  },
};

const FIELD_LABELS = {
  studentName: "Name",
  studentPhone: "Phone",
  college: "College",
  amount: "Amount",
  utr: "UTR",
  paymentScreenshot: "Payment Screenshot",
  status: "Status",
  attendanceStatus: "Attendance",
};

function getAuditActionBadgeConfig(rawAction) {
  const key = typeof rawAction === "string" ? rawAction.trim().toLowerCase() : "";
  const canonical = key === "checked_in" ? "check_in" : key;
  if (AUDIT_ACTION_CONFIG[canonical]) {
    return {
      action: canonical,
      ...AUDIT_ACTION_CONFIG[canonical],
    };
  }
  return {
    action: canonical || "unknown",
    label: canonical ? canonical.replace(/_/g, " ") : "Event",
    badgeClass:
      "inline-flex items-center rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700",
    group: "other",
  };
}

function getAuditActionFilterOptions() {
  return Object.entries(AUDIT_ACTION_CONFIG).map(([value, cfg]) => ({
    value,
    label: cfg.label,
    group: cfg.group,
  }));
}

function formatChangeValue(val) {
  if (val === undefined || val === null || val === "") return "—";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

/**
 * Extracts structured before/after rows from an audit event's `changes` object.
 */
function extractAuditChangeRows(changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    return [];
  }

  return Object.entries(changes).map(([field, delta]) => {
    const label = FIELD_LABELS[field] || field;
    if (
      delta &&
      typeof delta === "object" &&
      !Array.isArray(delta) &&
      ("from" in delta || "to" in delta)
    ) {
      return {
        field,
        label,
        from: formatChangeValue(delta.from),
        to: formatChangeValue(delta.to),
        hasDiff: true,
      };
    }
    return {
      field,
      label,
      from: "—",
      to: formatChangeValue(delta),
      hasDiff: false,
    };
  });
}

function buildAuditQueryParams({
  page = 1,
  limit = 20,
  action = "all",
  event = "all",
  status = "all",
  reviewer = "",
  search = "",
  from = "",
  to = "",
} = {}) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  if (action && action !== "all") params.set("action", action);
  if (event && event !== "all") params.set("event", event);
  if (status && status !== "all") params.set("status", status);
  if (reviewer && reviewer.trim()) params.set("reviewer", reviewer.trim());
  if (search && search.trim()) params.set("search", search.trim());
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return params;
}

module.exports = {
  AUDIT_ACTION_CONFIG,
  getAuditActionBadgeConfig,
  getAuditActionFilterOptions,
  extractAuditChangeRows,
  buildAuditQueryParams,
};
