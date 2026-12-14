"use client";

import { Plus } from "@/lib/icons";
import { AdminModalFrame } from "./AdminModalFrame";

export type EventFormState = {
  name: string;
  slug: string;
  description: string;
  venue: string;
  fee: string;
  date: string;
  capacity: string;
  status: "open" | "draft";
  waitlistEnabled: boolean;
};

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventForm: EventFormState;
  onEventFormChange: (form: EventFormState) => void;
  onCreateEvent: (e: React.FormEvent) => Promise<boolean>;
  errorMsg?: string;
  isSubmitting?: boolean;
}

export function CreateEventModal({
  isOpen,
  onClose,
  eventForm,
  onEventFormChange,
  onCreateEvent,
  errorMsg,
  isSubmitting = false,
}: CreateEventModalProps) {
  async function handleSubmit(e: React.FormEvent) {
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
      icon={<Plus size={14} className="shrink-0 text-zinc-500" aria-hidden="true" />}
      closeLabel="Close publish event dialog"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Event Title *
            </label>
            <input
              required
              autoFocus
              placeholder="e.g. Coding War"
              className="field-input text-xs"
              value={eventForm.name}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, name: e.target.value })
              }
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              URL Slug *
            </label>
            <input
              required
              placeholder="e.g. coding-war"
              className="field-input font-mono text-xs"
              value={eventForm.slug}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, slug: e.target.value })
              }
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Registration Fee (₹)
            </label>
            <input
              type="number"
              min={0}
              placeholder="0 if free"
              className="field-input font-mono text-xs"
              value={eventForm.fee}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, fee: e.target.value })
              }
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Seat Capacity
            </label>
            <input
              type="number"
              min={0}
              placeholder="Leave empty for unlimited"
              className="field-input font-mono text-xs"
              value={eventForm.capacity}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, capacity: e.target.value })
              }
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Venue / Location
            </label>
            <input
              placeholder="e.g. Audi 2 / Online"
              className="field-input text-xs"
              value={eventForm.venue}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, venue: e.target.value })
              }
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Date
            </label>
            <input
              type="date"
              className="field-input font-mono text-xs"
              value={eventForm.date}
              onChange={(e) =>
                onEventFormChange({ ...eventForm, date: e.target.value })
              }
            />
          </div>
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
