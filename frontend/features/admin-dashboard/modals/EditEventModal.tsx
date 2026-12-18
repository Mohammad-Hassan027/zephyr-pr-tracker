"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "@/lib/icons";
import { getWaitlistDisableWarning } from "@/lib/admin-event-lifecycle";
import { validateEventFormInput } from "@/lib/admin-event-form";
import type { EventFormState } from "@/lib/admin-event-form";
import type { ClubInfo, EventItem } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";
import { EventFormBody } from "./EventFormBody";

export type EditEventFormState = EventFormState;

interface EditEventModalProps {
  isOpen: boolean;
  event: EventItem | null;
  existingEvents: EventItem[];
  club: ClubInfo | null;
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
  club,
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

  const waitlistDisableWarning = !editEventForm.waitlistEnabled
    ? getWaitlistDisableWarning(event?.waitlistedCount)
    : null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setHasAttemptedSubmit(true);
    const validation = validateEventFormInput(
      { ...editEventForm, slug: event?.slug ?? "" },
      { existingEvents, currentEventId: event?._id },
    );
    if (validation.valid) onSaveEvent(e);
  }

  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="edit-event-title"
      title={`Edit Event: ${event?.name ?? ""}`}
      closeLabel="Close edit event dialog"
      maxWidthClass="max-w-3xl"
    >
      <form
        data-lifecycle-status={editEventForm.status}
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <EventFormBody
          form={editEventForm}
          onChange={onEditEventFormChange}
          mode="edit"
          club={club}
          existingEvents={existingEvents}
          eventId={event?._id}
          showValidationErrors={hasAttemptedSubmit}
          waitlistWarning={waitlistDisableWarning}
        />
        {errorMsg && (
          <div
            role="alert"
            className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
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
