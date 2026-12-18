"use client";

import { useEffect, useState } from "react";
import { Plus } from "@/lib/icons";
import {
  validateEventFormInput,
  slugifyEventName,
} from "@/lib/admin-event-form";
import type { EventItem } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";

export type EventFormState = {
  name: string;
  slug: string;
  description: string;
  venue: string;
  fee: string;
  date: string;
  time: string;
  registrationDeadline: string;
  registrationDeadlineTime: string;
  capacity: string;
  status: "open" | "draft";
  waitlistEnabled: boolean;
};

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventForm: EventFormState;
  existingEvents: EventItem[];
  onEventFormChange: (form: EventFormState) => void;
  onCreateEvent: (e: React.FormEvent) => Promise<boolean>;
  errorMsg?: string;
  isSubmitting?: boolean;
}

export function CreateEventModal({
  isOpen,
  onClose,
  eventForm,
  existingEvents,
  onEventFormChange,
  onCreateEvent,
  errorMsg,
  isSubmitting = false,
}: CreateEventModalProps) {
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const validation = validateEventFormInput(eventForm, { existingEvents });
  const visibleError = (field: keyof EventFormState) =>
    hasAttemptedSubmit || Boolean(eventForm[field])
      ? validation.fieldErrors[field]
      : undefined;

  useEffect(() => {
    if (!isOpen) {
      setSlugManuallyEdited(false);
      setHasAttemptedSubmit(false);
    }
  }, [isOpen]);

  async function handleSubmit(e: React.FormEvent) {
    setHasAttemptedSubmit(true);
    if (!validation.valid) {
      e.preventDefault();
      return;
    }
    const ok = await onCreateEvent(e);
    if (ok) onClose();
  }

  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="create-event-title"
      title="Publish New Event"
      badge="Event Catalog"
      icon={
        <Plus size={14} className="shrink-0 text-zinc-500" aria-hidden="true" />
      }
      closeLabel="Close publish event dialog"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-event-name"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Event Title *
            </label>
            <input
              required
              id="create-event-name"
              autoFocus
              placeholder="e.g. Coding War"
              className="field-input text-xs"
              value={eventForm.name}
              onChange={(e) => {
                const name = e.target.value;
                onEventFormChange({
                  ...eventForm,
                  name,
                  ...(!slugManuallyEdited
                    ? { slug: slugifyEventName(name) }
                    : {}),
                });
              }}
              aria-invalid={Boolean(visibleError("name"))}
            />
            {visibleError("name") && (
              <p role="alert" className="mt-1 text-[11px] text-rose-700">
                {visibleError("name")}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="create-event-slug"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              URL Slug *
            </label>
            <input
              required
              id="create-event-slug"
              placeholder="e.g. coding-war"
              className="field-input font-mono text-xs"
              value={eventForm.slug}
              onChange={(e) => {
                setSlugManuallyEdited(true);
                onEventFormChange({ ...eventForm, slug: e.target.value });
              }}
              aria-invalid={Boolean(visibleError("slug"))}
            />
            {visibleError("slug") && (
              <p role="alert" className="mt-1 text-[11px] text-rose-700">
                {visibleError("slug")}
              </p>
            )}
            <p
              className="mt-1 truncate font-mono text-[10px] text-zinc-500"
              aria-live="polite"
            >
              /events/{eventForm.slug || "<slug>"}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-event-fee"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Registration Fee (₹)
            </label>
            <input
              type="number"
              id="create-event-fee"
              min={0}
              placeholder="0 if free"
              className="field-input font-mono text-xs"
              value={eventForm.fee}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, fee: e.target.value })
              }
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
              htmlFor="create-event-capacity"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Seat Capacity
            </label>
            <input
              type="number"
              id="create-event-capacity"
              min={0}
              placeholder="Leave empty for unlimited"
              className="field-input font-mono text-xs"
              value={eventForm.capacity}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, capacity: e.target.value })
              }
              aria-invalid={Boolean(visibleError("capacity"))}
            />
            {visibleError("capacity") && (
              <p role="alert" className="mt-1 text-[11px] text-rose-700">
                {visibleError("capacity")}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-event-venue"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Venue / Location
            </label>
            <input
              placeholder="e.g. Audi 2 / Online"
              id="create-event-venue"
              className="field-input text-xs"
              value={eventForm.venue}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, venue: e.target.value })
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="create-event-date"
                className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
              >
                Event Date
              </label>
              <input
                id="create-event-date"
                type="date"
                className="field-input font-mono text-xs"
                value={eventForm.date}
                onChange={(e) =>
                  onEventFormChange({ ...eventForm, date: e.target.value })
                }
                aria-invalid={Boolean(visibleError("date"))}
              />
            </div>
            <div>
              <label
                htmlFor="create-event-time"
                className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
              >
                Time (optional)
              </label>
              <input
                id="create-event-time"
                type="time"
                className="field-input font-mono text-xs"
                value={eventForm.time}
                onChange={(e) =>
                  onEventFormChange({ ...eventForm, time: e.target.value })
                }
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

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-event-deadline"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Registration Deadline (optional)
            </label>
            <input
              id="create-event-deadline"
              type="date"
              className="field-input font-mono text-xs"
              value={eventForm.registrationDeadline}
              onChange={(e) =>
                onEventFormChange({
                  ...eventForm,
                  registrationDeadline: e.target.value,
                })
              }
              aria-invalid={Boolean(visibleError("registrationDeadline"))}
            />
          </div>
          <div>
            <label
              htmlFor="create-event-deadline-time"
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-400"
            >
              Deadline Time (optional)
            </label>
            <input
              id="create-event-deadline-time"
              type="time"
              className="field-input font-mono text-xs"
              value={eventForm.registrationDeadlineTime}
              onChange={(e) =>
                onEventFormChange({
                  ...eventForm,
                  registrationDeadlineTime: e.target.value,
                })
              }
              aria-invalid={Boolean(visibleError("registrationDeadline"))}
            />
          </div>
          {visibleError("registrationDeadline") && (
            <p role="alert" className="col-span-2 text-[11px] text-rose-700">
              {visibleError("registrationDeadline")}
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Initial Status
            </label>
            <select
              value={eventForm.status}
              onChange={(e) =>
                onEventFormChange({
                  ...eventForm,
                  status: e.target.value as "open" | "draft",
                })
              }
              className="field-input text-xs"
            >
              <option value="open">Open (Live immediately)</option>
              <option value="draft">Draft (Hidden until published)</option>
            </select>
          </div>
          <div className="flex items-end pb-1">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-700 w-full min-h-10">
              <input
                type="checkbox"
                checked={eventForm.waitlistEnabled}
                onChange={(e) =>
                  onEventFormChange({
                    ...eventForm,
                    waitlistEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-zinc-300 text-brand-600"
              />
              <span>Enable waitlist when full</span>
            </label>
          </div>
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Description
          </label>
          <textarea
            placeholder="Event summary & rules (optional)"
            rows={2}
            className="field-input text-xs"
            value={eventForm.description}
            onChange={(e) =>
              onEventFormChange({ ...eventForm, description: e.target.value })
            }
          />
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}
        {validation.warnings.map((warning) => (
          <p key={warning} role="status" className="text-[11px] text-amber-700">
            {warning}
          </p>
        ))}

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
            {isSubmitting ? "Publishing…" : "+ Publish Event"}
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
}
