"use client";

import { AlertTriangle, Clock } from "@/lib/icons";
import { getWaitlistDisableWarning } from "@/lib/admin-event-lifecycle";
import { getWaitlistPromotionEligibility } from "@/lib/event-lifecycle";
import type { CapacityHistoryEntry, EventItem } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";

export type CapacityFormState = {
  capacity: string;
  reason: string;
  promoteWaitlist: boolean;
  waitlistEnabled: boolean;
};

interface CapacityOverrideModalProps {
  isOpen: boolean;
  event: EventItem | null;
  capacityForm: CapacityFormState;
  onCapacityFormChange: (form: CapacityFormState) => void;
  capacityHistory: CapacityHistoryEntry[];
  capacityLoading: boolean;
  capacitySaving: boolean;
  capacityMsg: { type: "success" | "error"; text: string } | null;
  onClose: () => void;
  onSaveCapacityOverride: (e: React.FormEvent) => void;
}

export function CapacityOverrideModal({
  isOpen,
  event,
  capacityForm,
  onCapacityFormChange,
  capacityHistory,
  capacityLoading,
  capacitySaving,
  capacityMsg,
  onClose,
  onSaveCapacityOverride,
}: CapacityOverrideModalProps) {
  if (!isOpen || !event) return null;

  const promotionEligibility = getWaitlistPromotionEligibility(event);
  const isPromotionBlocked = !promotionEligibility.eligible;

  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="capacity-override-title"
      title={event.name}
      badge="Admin Capacity Override"
      closeLabel="Close capacity override dialog"
      maxWidthClass="max-w-lg"
    >
      {/* Current Metrics */}
      <div className="grid grid-cols-3 gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 p-3 text-center font-mono text-xs">
        <div>
          <div className="text-[10px] uppercase text-zinc-400">Approved</div>
          <div className="mt-0.5 font-bold text-zinc-900">
            {event.approvedCount ?? 0}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-zinc-400">Capacity</div>
          <div className="mt-0.5 font-bold text-zinc-900">
            {event.capacity !== null && event.capacity !== undefined
              ? event.capacity
              : "∞"}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-zinc-400">Waitlisted</div>
          <div className="mt-0.5 font-bold text-purple-700">
            {event.waitlistedCount ?? 0}
          </div>
        </div>
      </div>

      <form onSubmit={onSaveCapacityOverride} className="space-y-3">
        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            New Maximum Capacity (Leave blank for unlimited)
          </label>
          <input
            type="number"
            min={0}
            placeholder="Unlimited"
            value={capacityForm.capacity}
            onChange={(e) =>
              onCapacityFormChange({ ...capacityForm, capacity: e.target.value })
            }
            className="field-input font-mono text-xs"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Override Reason (Required for audit trail) *
          </label>
          <input
            type="text"
            required
            placeholder="e.g. Expanded to Main Auditorium (+25 seats)"
            value={capacityForm.reason}
            onChange={(e) =>
              onCapacityFormChange({ ...capacityForm, reason: e.target.value })
            }
            className="field-input text-xs"
          />
        </div>

        <div className="space-y-2 rounded-lg border border-zinc-200/70 bg-zinc-50/70 p-3 text-xs">
          <label className="flex cursor-pointer items-center gap-2 text-zinc-700">
            <input
              type="checkbox"
              checked={capacityForm.waitlistEnabled}
              onChange={(e) =>
                onCapacityFormChange({
                  ...capacityForm,
                  waitlistEnabled: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-zinc-300 text-brand-600"
            />
            <span>Allow waitlist registrations when event is full</span>
          </label>
          {!capacityForm.waitlistEnabled &&
            getWaitlistDisableWarning(event.waitlistedCount) && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
              >
                <AlertTriangle
                  size={14}
                  className="mt-0.5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
                <span>{getWaitlistDisableWarning(event.waitlistedCount)}</span>
              </div>
            )}
          <label
            className={`flex items-center gap-2 ${
              isPromotionBlocked
                ? "cursor-not-allowed text-zinc-400"
                : "cursor-pointer text-zinc-700"
            }`}
          >
            <input
              type="checkbox"
              disabled={isPromotionBlocked}
              checked={!isPromotionBlocked && capacityForm.promoteWaitlist}
              onChange={(e) =>
                onCapacityFormChange({
                  ...capacityForm,
                  promoteWaitlist: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-zinc-300 text-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
            />
            <span>Automatically promote waitlisted attendees when capacity increases</span>
          </label>
          {isPromotionBlocked && promotionEligibility.message && (
            <div className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-600">
              <Clock
                size={14}
                className="mt-0.5 shrink-0 text-zinc-400"
                aria-hidden="true"
              />
              <span>{promotionEligibility.message}</span>
            </div>
          )}
        </div>

        {capacityMsg && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              capacityMsg.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {capacityMsg.text}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary px-3 py-2 text-xs"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={capacitySaving}
            className="btn-primary px-4 py-2 text-xs"
          >
            {capacitySaving ? "Saving Override..." : "Apply Capacity Override"}
          </button>
        </div>
      </form>

      {/* Capacity Audit History */}
      <div className="space-y-2 border-t border-zinc-100 pt-3">
        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-400">
          <span>Capacity Audit History</span>
          <span>{capacityHistory.length} entries</span>
        </div>

        {capacityLoading ? (
          <p className="font-mono text-xs text-zinc-400">Loading audit history...</p>
        ) : capacityHistory.length === 0 ? (
          <p className="text-xs text-zinc-400">No capacity changes recorded yet.</p>
        ) : (
          <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
            {capacityHistory.map((entry, idx) => (
              <div
                key={entry._id || `${entry.timestamp}-${idx}`}
                className="space-y-1 rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span
                    className={`font-semibold ${
                      entry.isOverride ? "text-amber-700" : "text-zinc-800"
                    }`}
                  >
                    {entry.action.replace(/_/g, " ").toUpperCase()}
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {entry.timestamp
                      ? new Date(entry.timestamp).toLocaleString()
                      : "—"}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-zinc-700">
                  {entry.previousCapacity === null ? "Unlimited" : entry.previousCapacity}{" "}
                  → {entry.newCapacity === null ? "Unlimited" : entry.newCapacity}{" "}
                  <span className="text-zinc-400">
                    (approved at change: {entry.approvedCountAtChange})
                  </span>
                </div>
                {entry.reason && (
                  <p className="text-[11px] text-zinc-600">{entry.reason}</p>
                )}
                {entry.performedBy && (
                  <p className="font-mono text-[10px] text-zinc-400">
                    By: {entry.performedBy}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AdminModalFrame>
  );
}
