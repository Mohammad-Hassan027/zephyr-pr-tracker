"use client";

import type { Member } from "../admin-dashboard.types";
import { AdminModalFrame } from "./AdminModalFrame";

interface EditMemberModalProps {
  isOpen: boolean;
  member: Member | null;
  editMemberName: string;
  onEditMemberNameChange: (name: string) => void;
  onClose: () => void;
  onSaveMember: (e: React.FormEvent) => void;
}

export function EditMemberModal({
  isOpen,
  member,
  editMemberName,
  onEditMemberNameChange,
  onClose,
  onSaveMember,
}: EditMemberModalProps) {
  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="edit-member-title"
      title={`Edit PR Member: ${member?.code ?? ""}`}
      closeLabel="Close edit member dialog"
      maxWidthClass="max-w-sm"
    >
      <form onSubmit={onSaveMember} className="space-y-3">
        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Full Name
          </label>
          <input
            required
            value={editMemberName}
            onChange={(e) => onEditMemberNameChange(e.target.value)}
            className="field-input text-xs"
            autoFocus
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
            Save Member
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
}
