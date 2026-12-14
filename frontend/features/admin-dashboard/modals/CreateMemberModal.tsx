"use client";

import { Plus } from "@/lib/icons";
import { AdminModalFrame } from "./AdminModalFrame";

export type MemberFormState = {
  name: string;
  code: string;
  password: string;
};

interface CreateMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  memberForm: MemberFormState;
  onMemberFormChange: (form: MemberFormState) => void;
  onCreateMember: (e: React.FormEvent) => Promise<boolean>;
  errorMsg?: string;
  isSubmitting?: boolean;
}

export function CreateMemberModal({
  isOpen,
  onClose,
  memberForm,
  onMemberFormChange,
  onCreateMember,
  errorMsg,
  isSubmitting = false,
}: CreateMemberModalProps) {
  async function handleSubmit(e: React.FormEvent) {
    const ok = await onCreateMember(e);
    if (ok) onClose();
  }

  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="create-member-title"
      title="Onboard PR Member"
      badge="PR Access"
      icon={<Plus size={14} className="shrink-0 text-zinc-500" aria-hidden="true" />}
      closeLabel="Close onboard member dialog"
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Full Name *
          </label>
          <input
            required
            autoFocus
            placeholder="e.g. Aman Gupta"
            aria-label="PR member full name"
            className="field-input text-xs"
            value={memberForm.name}
            onChange={(e) =>
              onMemberFormChange({ ...memberForm, name: e.target.value })
            }
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Referral Code <span className="normal-case text-zinc-300">(optional)</span>
          </label>
          <input
            placeholder="Auto-generated if empty (e.g. AMAN12)"
            aria-label="Referral code"
            className="field-input font-mono text-xs uppercase"
            value={memberForm.code}
            onChange={(e) =>
              onMemberFormChange({ ...memberForm, code: e.target.value })
            }
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Login PIN <span className="normal-case text-zinc-300">(optional)</span>
          </label>
          <input
            placeholder="Auto-generated 6-digit PIN if empty"
            aria-label="Login PIN"
            className="field-input font-mono text-xs"
            value={memberForm.password}
            onChange={(e) =>
              onMemberFormChange({ ...memberForm, password: e.target.value })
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
            {isSubmitting ? "Adding…" : "+ Add PR Member"}
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
}
