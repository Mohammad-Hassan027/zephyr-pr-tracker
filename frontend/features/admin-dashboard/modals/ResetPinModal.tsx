"use client";

import { Key } from "@/lib/icons";
import { AdminModalFrame } from "./AdminModalFrame";

interface ResetPinModalProps {
  result: { name: string; code: string; pin: string } | null;
  onClose: () => void;
}

export function ResetPinModal({ result, onClose }: ResetPinModalProps) {
  return (
    <AdminModalFrame
      isOpen={Boolean(result)}
      onClose={onClose}
      titleId="reset-pin-title"
      title="New PIN Generated"
      icon={<Key size={14} className="shrink-0 text-amber-600" aria-hidden="true" />}
      closeLabel="Close new PIN dialog"
      maxWidthClass="max-w-sm"
    >
      {result && (
        <div className="space-y-4">
          <p className="text-xs text-zinc-500">
            A new 6-digit login PIN was generated for{" "}
            <strong className="text-zinc-800">{result.name}</strong> ({result.code}):
          </p>
          <div className="rounded-lg border border-brand-200 bg-brand-50/70 p-4 text-center">
            <p className="font-mono text-[10px] uppercase tracking-wider text-brand-600">
              Temporary Access PIN
            </p>
            <p className="mt-1 break-all font-mono text-2xl font-bold tracking-widest text-brand-900">
              {result.pin}
            </p>
          </div>
          <p className="font-mono text-[11px] text-zinc-400">
            Share this PIN directly with the member. It will not be displayed again.
          </p>
          <div className="flex justify-end border-t border-zinc-100 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-primary w-full px-4 py-2 text-xs min-[400px]:w-auto"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </AdminModalFrame>
  );
}
