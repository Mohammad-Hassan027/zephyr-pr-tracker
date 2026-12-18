"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "@/lib/icons";
import { getWaitlistDisableWarning } from "@/lib/admin-event-lifecycle";
import { validateEventFormInput } from "@/lib/admin-event-form";
import type { EventItem } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";

export type EditEventFormState = {
  name: string;
  description: string;
  venue: string;
  fee: string;
  date: string;
  time: string;
  registrationDeadline: string;
  registrationDeadlineTime: string;
  capacity: string;
  status: "draft" | "open" | "closed" | "completed";
  waitlistEnabled: boolean;
};

interface EditEventModalProps {
  isOpen: boolean;
  event: EventItem | null;
  existingEvents: EventItem[];
  editEventForm: EditEventFormState;
  onEditEventFormChange: (form: EditEventFormState) => void;
  onClose: () => void;
  onSaveEvent: (e: React.FormEvent) => void;
  isSubmitting?: boolean;
  errorMsg?: string | null;
}

export function EditEventModal({
  isOpen,
  event,
  existingEvents,
  editEventForm,
  onEditEventFormChange,
  onClose,
  onSaveEvent,
  isSubmitting = false,
  errorMsg = null,
}: EditEventModalProps) {
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  useEffect(() => {
    if (!isOpen) setHasAttemptedSubmit(false);
  }, [isOpen]);
  const validation = validateEventFormInput(
    { ...editEventForm, slug: event?.slug ?? "" },
    { existingEvents, currentEventId: event?._id },
  );
  const visibleError = (field: keyof EditEventFormState | "slug") =>
    hasAttemptedSubmit ||
    Boolean(editEventForm[field as keyof EditEventFormState])
      ? validation.fieldErrors[field]
      : undefined;
  const waitlistDisableWarning = !editEventForm.waitlistEnabled
    ? getWaitlistDisableWarning(event?.waitlistedCount)
    : null;

  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="edit-event-title"
      title={`Edit Event: ${event?.name ?? ""}`}
      closeLabel="Close edit event dialog"
      maxWidthClass="max-w-lg"
    >
      <form
        onSubmit={(e) => {
          setHasAttemptedSubmit(true);
          if (!validation.valid) e.preventDefault();
          else onSaveEvent(e);
        }}
        className="space-y-3"
      >
        <div>
          <label
            htmlFor="edit-event-name"
            className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
          >
            Event Title
          </label>
          <input
            required
            id="edit-event-name"
            value={editEventForm.name}
            onChange={(e) =>
              onEditEventFormChange({ ...editEventForm, name: e.target.value })
            }
            className="field-input text-xs"
            aria-invalid={Boolean(visibleError("name"))}
          />
          {visibleError("name") && (
            <p role="alert" className="mt-1 text-[11px] text-rose-700">
              {visibleError("name")}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="edit-event-fee"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Fee (₹)
            </label>
            <input
              type="number"
              id="edit-event-fee"
              value={editEventForm.fee}
              onChange={(e) =>
                onEditEventFormChange({ ...editEventForm, fee: e.target.value })
              }
              className="field-input font-mono text-xs"
              aria-invalid={Boolean(visibleError("fee"))}
            />
            {visibleError("fee") && (
              <p role="alert" className="mt-1 text-[11px] text-rose-700">
                {visibleError("fee")}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="edit-event-capacity"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Seat Capacity
            </label>
            <input
              type="number"
              id="edit-event-capacity"
              placeholder="Unlimited"
              value={editEventForm.capacity}
              onChange={(e) =>
                onEditEventFormChange({
                  ...editEventForm,
                  capacity: e.target.value,
                })
              }
              className="field-input font-mono text-xs"
              aria-invalid={Boolean(visibleError("capacity"))}
            />
            {visibleError("capacity") && (
              <p role="alert" className="mt-1 text-[11px] text-rose-700">
                {visibleError("capacity")}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="edit-event-venue"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Venue
            </label>
            <input
              value={editEventForm.venue}
              id="edit-event-venue"
              onChange={(e) =>
                onEditEventFormChange({
                  ...editEventForm,
                  venue: e.target.value,
                })
              }
              className="field-input text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="edit-event-date"
                className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
              >
                Event Date
              </label>
              <input
                id="edit-event-date"
                type="date"
                value={editEventForm.date}
                onChange={(e) =>
                  onEditEventFormChange({
                    ...editEventForm,
                    date: e.target.value,
                  })
                }
                className="field-input font-mono text-xs"
                aria-invalid={Boolean(visibleError("date"))}
              />
            </div>
            <div>
              <label
                htmlFor="edit-event-time"
                className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
              >
                Time (optional)
              </label>
              <input
                id="edit-event-time"
                type="time"
                value={editEventForm.time}
                onChange={(e) =>
                  onEditEventFormChange({
                    ...editEventForm,
                    time: e.target.value,
                  })
                }
                className="field-input font-mono text-xs"
                aria-invalid={Boolean(visibleError("date"))}
              />
            </div>
            {visibleError("date") && (
              <p role="alert" className="col-span-2 text-[11px] text-rose-700">
                {visibleError("date")}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="edit-event-deadline"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Registration Deadline (optional)
            </label>
            <input
              id="edit-event-deadline"
              type="date"
              value={editEventForm.registrationDeadline}
              onChange={(e) =>
                onEditEventFormChange({
                  ...editEventForm,
                  registrationDeadline: e.target.value,
                })
              }
              className="field-input font-mono text-xs"
              aria-invalid={Boolean(visibleError("registrationDeadline"))}
            />
          </div>
          <div>
            <label
              htmlFor="edit-event-deadline-time"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Deadline Time (optional)
            </label>
            <input
              id="edit-event-deadline-time"
              type="time"
              value={editEventForm.registrationDeadlineTime}
              onChange={(e) =>
                onEditEventFormChange({
                  ...editEventForm,
                  registrationDeadlineTime: e.target.value,
                })
              }
              className="field-input font-mono text-xs"
              aria-invalid={Boolean(visibleError("registrationDeadline"))}
            />
          </div>
          {visibleError("registrationDeadline") && (
            <p role="alert" className="col-span-2 text-[11px] text-rose-700">
              {visibleError("registrationDeadline")}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Lifecycle Status
            </label>
            <select
              value={editEventForm.status}
              onChange={(e) =>
                onEditEventFormChange({
                  ...editEventForm,
                  status: e.target.value as EditEventFormState["status"],
                })
              }
              className="field-input text-xs"
            >
              <option value="open">Open</option>
              <option value="draft">Draft</option>
              <option value="closed">Closed</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-700">
              <input
                type="checkbox"
                checked={editEventForm.waitlistEnabled}
                onChange={(e) =>
                  onEditEventFormChange({
                    ...editEventForm,
                    waitlistEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-zinc-300 text-brand-600"
              />
              <span>Waitlist enabled when full</span>
            </label>
          </div>
        </div>

        {waitlistDisableWarning && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertTriangle
              size={14}
              className="mt-0.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>{waitlistDisableWarning}</span>
          </div>
        )}
        {validation.warnings.map((warning) => (
          <p key={warning} role="status" className="text-[11px] text-amber-700">
            {warning}
          </p>
        ))}

        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Description
          </label>
          <textarea
            rows={2}
            value={editEventForm.description}
            onChange={(e) =>
              onEditEventFormChange({
                ...editEventForm,
                description: e.target.value,
              })
            }
            className="field-input text-xs"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="btn-secondary px-3 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-primary px-4 py-2 text-xs"
          >
            {isSubmitting ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
}
