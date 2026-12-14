"use client";

import type { EventItem } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";

export type EditEventFormState = {
  name: string;
  description: string;
  venue: string;
  fee: string;
  date: string;
  capacity: string;
};

interface EditEventModalProps {
  isOpen: boolean;
  event: EventItem | null;
  editEventForm: EditEventFormState;
  onEditEventFormChange: (form: EditEventFormState) => void;
  onClose: () => void;
  onSaveEvent: (e: React.FormEvent) => void;
}

export function EditEventModal({
  isOpen,
  event,
  editEventForm,
  onEditEventFormChange,
  onClose,
  onSaveEvent,
}: EditEventModalProps) {
  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="edit-event-title"
      title={`Edit Event: ${event?.name ?? ""}`}
      closeLabel="Close edit event dialog"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={onSaveEvent} className="space-y-3">
        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Event Title
          </label>
          <input
            required
            value={editEventForm.name}
            onChange={(e) =>
              onEditEventFormChange({ ...editEventForm, name: e.target.value })
            }
            className="field-input text-xs"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Fee (₹)
            </label>
            <input
              type="number"
              value={editEventForm.fee}
              onChange={(e) =>
                onEditEventFormChange({ ...editEventForm, fee: e.target.value })
              }
              className="field-input font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Seat Capacity
            </label>
            <input
              type="number"
              placeholder="Unlimited"
              value={editEventForm.capacity}
              onChange={(e) =>
                onEditEventFormChange({
                  ...editEventForm,
                  capacity: e.target.value,
                })
              }
              className="field-input font-mono text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Venue
            </label>
            <input
              value={editEventForm.venue}
              onChange={(e) =>
                onEditEventFormChange({ ...editEventForm, venue: e.target.value })
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Date
            </label>
            <input
              type="date"
              value={editEventForm.date}
              onChange={(e) =>
                onEditEventFormChange({ ...editEventForm, date: e.target.value })
              }
              className="field-input font-mono text-xs"
            />
          </div>
        </div>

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

        <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary px-3 py-2 text-xs"
          >
            Cancel
          </button>
          <button type="submit" className="btn-primary px-4 py-2 text-xs">
            Save Changes
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
}
