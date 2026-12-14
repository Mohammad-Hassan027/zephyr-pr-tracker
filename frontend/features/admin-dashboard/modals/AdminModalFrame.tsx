"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";

interface AdminModalFrameProps {
  isOpen: boolean;
  onClose: () => void;
  titleId: string;
  title: ReactNode;
  badge?: string;
  icon?: ReactNode;
  closeLabel?: string;
  maxWidthClass?: string;
  children: ReactNode;
}

export function AdminModalFrame({
  isOpen,
  onClose,
  titleId,
  title,
  badge,
  icon,
  closeLabel = "Close dialog",
  maxWidthClass = "max-w-md",
  children,
}: AdminModalFrameProps) {
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal-panel ${maxWidthClass} space-y-4 shadow-elevated`}>
        <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
          <div className="min-w-0">
            {badge && <span className="pill-chip mb-1.5">{badge}</span>}
            <div className="flex min-w-0 items-center gap-2">
              {icon}
              <h3
                id={titleId}
                className="min-w-0 break-words text-sm font-bold text-zinc-900"
              >
                {title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            aria-label={closeLabel}
          >
            ✕
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}
