import type { ReviewModalState } from "./review-queue.types";

interface ReviewDialogProps {
  dialogModal: ReviewModalState;
  selectedCount: number;
  noteText: string;
  onNoteChange: (text: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ReviewDialog({
  dialogModal,
  selectedCount,
  noteText,
  onNoteChange,
  onCancel,
  onConfirm,
}: ReviewDialogProps) {
  if (!dialogModal.isOpen) return null;

  const title = dialogModal.isBulk
    ? `Reject ${selectedCount} Selected Registrations`
    : "Reject Registration";
  const chips = [
    "Duplicate submission",
    "Suspicious registration",
    "Payment dispute",
    "Registration does not meet event requirements",
  ];

  return (
    <div className="modal-backdrop bg-zinc-950/60" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title">
      <div className="modal-panel space-y-4">
        <div>
          <h3 id="review-dialog-title" className="text-base font-bold text-zinc-900">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500">
            Provide a reason for rejection. This note will appear on the participant&apos;s status page.
          </p>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Rejection Reason
          </label>
          <textarea
            value={noteText}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="e.g. Duplicate or suspicious registration"
            rows={3}
            className="field-input min-h-28 resize-y text-sm"
            autoFocus
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => onNoteChange(chip)}
                className="min-h-8 max-w-full break-words rounded border border-zinc-200 bg-zinc-50 px-2 py-1 text-left text-[11px] text-zinc-600 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
          <button type="button" onClick={onCancel} className="btn-secondary px-3 py-2 text-xs">
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-subtle transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
          >
            Confirm Rejection
          </button>
        </div>
      </div>
    </div>
  );
}
