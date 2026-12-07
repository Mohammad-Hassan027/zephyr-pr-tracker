"use client";

import type { HistoryItem } from "@/lib/api/types";

const ACTION_LABELS: Record<string, string> = {
  submitted: "Registration Submitted",
  waitlisted: "Added to Waitlist",
  waitlist_promoted: "Promoted from Waitlist",
  requested_correction: "Correction Requested",
  resubmitted: "Resubmitted with Corrections",
  approved: "Registration Approved",
  rejected: "Registration Rejected",
  cancelled: "Registration Cancelled",
  checked_in: "Gate Check-In Confirmed",
  check_in: "Gate Check-In Confirmed",
  duplicate_flag_resolved: "Duplicate Flag Resolved",
};

const ACTION_BORDER_STYLES: Record<string, string> = {
  approved: "border-emerald-400",
  waitlisted: "border-purple-400",
  waitlist_promoted: "border-emerald-500",
  rejected: "border-rose-400",
  cancelled: "border-zinc-400",
  requested_correction: "border-amber-400",
  resubmitted: "border-brand-500",
  checked_in: "border-teal-500",
  check_in: "border-teal-500",
  duplicate_flag_resolved: "border-purple-400",
};

const FIELD_LABELS: Record<string, string> = {
  studentName: "Name",
  studentPhone: "Phone",
  college: "College",
  amount: "Amount",
  utr: "UTR",
  paymentScreenshot: "Payment Screenshot",
};

function formatActionLabel(action: string) {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  return action.replace(/_/g, " ");
}

function formatChangeEntries(changes?: Record<string, unknown> | null) {
  if (!changes || typeof changes !== "object") return [];
  return Object.entries(changes)
    .map(([field, delta]) => {
      const label = FIELD_LABELS[field] || field;
      if (
        delta &&
        typeof delta === "object" &&
        "from" in delta &&
        "to" in delta
      ) {
        const d = delta as { from?: unknown; to?: unknown };
        const fromVal = d.from === undefined || d.from === null || d.from === "" ? "empty" : String(d.from);
        const toVal = d.to === undefined || d.to === null || d.to === "" ? "empty" : String(d.to);
        return `${label}: ${fromVal} → ${toVal}`;
      }
      return label;
    });
}

export function buildFallbackHistory(record: {
  status: string;
  createdAt?: string;
  updatedAt?: string;
  reviewedBy?: string | null;
  rejectionReason?: string | null;
  correctionNote?: string | null;
  lastCorrectionRequestedAt?: string | null;
  resubmittedAt?: string | null;
}): HistoryItem[] {
  const items: HistoryItem[] = [];
  if (record.createdAt) {
    items.push({
      action: "submitted",
      status: "pending",
      performedBy: "contributor",
      note: "Initial submission",
      timestamp: record.createdAt,
    });
  }
  if (record.lastCorrectionRequestedAt || record.correctionNote) {
    items.push({
      action: "requested_correction",
      status: "needs_correction",
      performedBy: record.reviewedBy || null,
      note: record.correctionNote || "Correction requested",
      timestamp: record.lastCorrectionRequestedAt || record.updatedAt || new Date().toISOString(),
    });
  }
  if (record.resubmittedAt) {
    items.push({
      action: "resubmitted",
      status: "resubmitted",
      performedBy: "contributor",
      note: "Resubmitted corrected details for review",
      timestamp: record.resubmittedAt,
    });
  }
  if (record.status === "approved" || record.status === "rejected") {
    items.push({
      action: record.status,
      status: record.status,
      performedBy: record.reviewedBy || null,
      note: record.status === "rejected" ? record.rejectionReason || null : null,
      timestamp: record.updatedAt || new Date().toISOString(),
    });
  }
  return items;
}

export function hasCorrectionHistory(history?: HistoryItem[] | null): boolean {
  if (!Array.isArray(history)) return false;
  return history.some(
    (h) =>
      h.action === "requested_correction" ||
      h.action === "resubmitted" ||
      h.status === "needs_correction" ||
      h.status === "resubmitted",
  );
}

export default function RegistrationTimeline({
  history,
  title = "Audit & Correction Timeline",
}: {
  history: HistoryItem[];
  title?: string;
}) {
  if (!Array.isArray(history) || history.length === 0) return null;

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 space-y-2.5 text-xs font-mono">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold uppercase tracking-wider text-[10px] text-zinc-500">
          {title}
        </span>
        <span className="text-[10px] text-zinc-400">
          {history.length} {history.length === 1 ? "event" : "events"}
        </span>
      </div>

      <div className="space-y-2">
        {history.map((h, idx) => {
          const borderClass =
            ACTION_BORDER_STYLES[h.action] ||
            ACTION_BORDER_STYLES[h.status] ||
            "border-zinc-300";
          const changeLines = formatChangeEntries(h.changes);

          return (
            <div
              key={`${h.action}-${h.timestamp}-${idx}`}
              className={`border-l-2 ${borderClass} pl-2.5 py-1 space-y-1`}
            >
              <div className="flex flex-col gap-0.5 text-zinc-800 font-semibold sm:flex-row sm:items-center sm:justify-between">
                <span>{formatActionLabel(h.action)}</span>
                <span className="text-[10px] font-normal text-zinc-400">
                  {h.timestamp ? new Date(h.timestamp).toLocaleString() : "—"}
                </span>
              </div>

              {h.performedBy && (
                <div className="text-[11px] text-zinc-500">
                  Actor: <span className="font-semibold text-zinc-700">{h.performedBy}</span>
                </div>
              )}

              {h.note && (
                <div className="break-words text-[11px] text-zinc-700 font-sans font-medium bg-white p-1.5 rounded border border-zinc-200">
                  &quot;{h.note}&quot;
                </div>
              )}

              {changeLines.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 pt-0.5">
                  {changeLines.map((line, cIdx) => (
                    <li
                      key={cIdx}
                      className="rounded border border-brand-200/70 bg-brand-50/70 px-1.5 py-0.5 text-[10px] text-brand-800"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
