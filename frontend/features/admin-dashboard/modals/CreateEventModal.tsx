"use client";

import { useEffect, useState } from "react";
import { Plus } from "@/lib/icons";
import { validateEventFormInput } from "@/lib/admin-event-form";
import type { EventFormState, EventFormStatus } from "@/lib/admin-event-form";
import type { ClubInfo, EventItem } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";
import { EventFormBody } from "./EventFormBody";

export type { EventFormState } from "@/lib/admin-event-form";

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventForm: EventFormState;
  existingEvents: EventItem[];
  club: ClubInfo | null;
  onEventFormChange: (form: EventFormState) => void;
  onCreateEvent: (
    e: React.FormEvent,
    status: "draft" | "open",
  ) => Promise<boolean>;
  errorMsg?: string;
  isSubmitting?: boolean;
}

export function CreateEventModal({
  isOpen,
  onClose,
  eventForm,
  existingEvents,
  club,
  onEventFormChange,
  onCreateEvent,
  errorMsg,
  isSubmitting = false,
}: CreateEventModalProps) {
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [validationStatus, setValidationStatus] =
    useState<EventFormStatus>("draft");
  useEffect(() => {
    if (!isOpen) {
      setHasAttemptedSubmit(false);
      setValidationStatus("draft");
    }
  }, [isOpen]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;
    const status = submitter?.value === "open" ? "open" : "draft";
    setHasAttemptedSubmit(true);
    setValidationStatus(status);
    const validation = validateEventFormInput(
      { ...eventForm, status },
      { existingEvents },
    );
    if (!validation.valid) return;
    const ok = await onCreateEvent(e, status);
    if (ok) {
      setHasAttemptedSubmit(false);
      setValidationStatus("draft");
      onClose();
    }
  }

  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="create-event-title"
      title="Create an Event"
      badge="Event Catalog"
      icon={
        <Plus size={14} className="shrink-0 text-zinc-500" aria-hidden="true" />
      }
      closeLabel="Close publish event dialog"
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="rounded-lg border border-brand-100 bg-brand-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-700">
          Add the event basics, set registration details, then review the public
          preview before publishing. You can save a draft at any time.
        </p>
        <EventFormBody
          form={eventForm}
          onChange={onEventFormChange}
          mode="create"
          club={club}
          existingEvents={existingEvents}
          showValidationErrors={hasAttemptedSubmit}
          validationStatus={validationStatus}
        />
        {errorMsg && (
          <div
            role="alert"
            className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
          >
            {errorMsg}
          </div>
        )}
        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-col-reverse gap-2 border-t border-zinc-200 bg-card/95 px-4 py-3 backdrop-blur min-[400px]:flex-row min-[400px]:justify-end sm:-mx-6 sm:-mb-6 sm:px-6">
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
            name="status"
            value="draft"
            disabled={isSubmitting}
            className="btn-secondary px-3 py-2 text-xs"
          >
            {isSubmitting && validationStatus === "draft"
              ? "Saving…"
              : "Save as Draft"}
          </button>
          <button
            type="submit"
            name="status"
            value="open"
            disabled={isSubmitting}
            className="btn-primary px-4 py-2 text-xs"
          >
            {isSubmitting && validationStatus === "open"
              ? "Publishing…"
              : "Publish Event"}
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
}
