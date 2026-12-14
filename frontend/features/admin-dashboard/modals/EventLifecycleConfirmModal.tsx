"use client";

import { AlertTriangle } from "@/lib/icons";
import type { EventActionConfirmationSpec } from "@/lib/admin-event-lifecycle";
import type { EventItem } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";

interface EventLifecycleConfirmModalProps {
  isOpen: boolean;
  event: EventItem | null;
  spec: EventActionConfirmationSpec | null;
  isSubmitting: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function EventLifecycleConfirmModal({
  isOpen,
  event,
  spec,
  isSubmitting,
  errorMsg,
  onClose,
  onConfirm,
}: EventLifecycleConfirmModalProps) {
  if (!isOpen || !event || !spec) return null;

  const confirmButtonClass =
    spec.severity === "danger"
      ? "inline-flex min-h-10 items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white shadow-subtle transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
      : spec.severity === "warning"
        ? "inline-flex min-h-10 items-center justify-center rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white shadow-subtle transition hover:bg-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
        : "btn-primary px-4 py-2 text-xs";

  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : onClose}
      titleId="event-lifecycle-confirm-title"
      title={spec.title}
      badge="Confirm Event Action"
      icon={
        <AlertTriangle
          size={15}
          className={`shrink-0 ${
            spec.severity === "danger"
              ? "text-rose-600"
              : spec.severity === "warning"
                ? "text-amber-600"
                : "text-zinc-600"
          }`}
          aria-hidden="true"
        />
      }
      closeLabel="Close confirmation dialog"
      maxWidthClass="max-w-md"
    >
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-zinc-600">{spec.description}</p>

        <div className="grid grid-cols-3 gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 p-2.5 text-center font-mono text-[11px]">
          <div>
            <div className="text-[10px] uppercase text-zinc-400">Status</div>
            <div className="mt-0.5 font-semibold uppercase text-zinc-800">
              {event.status || "open"}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-zinc-400">Approved</div>
            <div className="mt-0.5 font-semibold text-zinc-800">
              {event.approvedCount ?? 0}
              {event.capacity !== null && event.capacity !== undefined
                ? ` / ${event.capacity}`
                : ""}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-zinc-400">Waitlisted</div>
            <div className="mt-0.5 font-semibold text-purple-700">
              {event.waitlistedCount ?? 0}
            </div>
          </div>
        </div>

        {spec.warnings.length > 0 && (
          <div
            role="alert"
            className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
          >
            {spec.warnings.map((warning, index) => (
              <div key={index} className="flex items-start gap-2">
                <AlertTriangle
                  size={14}
                  className="mt-0.5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-3 min-[400px]:flex-row min-[400px]:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="btn-secondary px-3 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className={confirmButtonClass}
          >
            {isSubmitting ? "Updating…" : spec.confirmLabel}
          </button>
        </div>
      </div>
    </AdminModalFrame>
  );
}
