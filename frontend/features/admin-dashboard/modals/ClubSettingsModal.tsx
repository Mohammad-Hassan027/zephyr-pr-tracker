"use client";

import Link from "next/link";
import { ArrowRight, Settings } from "@/lib/icons";
import { AdminModalFrame } from "./AdminModalFrame";

export type SettingsFormState = {
  name: string;
  currentPassword: string;
  newPassword: string;
};

interface ClubSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settingsForm: SettingsFormState;
  onSettingsFormChange: (form: SettingsFormState) => void;
  onSaveSettings: (e: React.FormEvent) => void;
  isSaving: boolean;
  settingsMsg: { type: "success" | "error"; text: string } | null;
}

export function ClubSettingsModal({
  isOpen,
  onClose,
  settingsForm,
  onSettingsFormChange,
  onSaveSettings,
  isSaving,
  settingsMsg,
}: ClubSettingsModalProps) {
  return (
    <AdminModalFrame
      isOpen={isOpen}
      onClose={onClose}
      titleId="club-settings-title"
      title="Club Settings"
      icon={<Settings size={14} className="shrink-0 text-zinc-500" aria-hidden="true" />}
      closeLabel="Close settings"
    >
      <form onSubmit={onSaveSettings} className="space-y-4">
        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
            Club Name
          </label>
          <input
            required
            value={settingsForm.name}
            onChange={(e) =>
              onSettingsFormChange({ ...settingsForm, name: e.target.value })
            }
            className="field-input text-xs"
            placeholder="Your club name"
          />
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/50 p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
            Change Password <span className="normal-case text-zinc-300">(optional)</span>
          </p>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              Current Password
            </label>
            <input
              type="password"
              value={settingsForm.currentPassword}
              onChange={(e) =>
                onSettingsFormChange({
                  ...settingsForm,
                  currentPassword: e.target.value,
                })
              }
              className="field-input text-xs"
              placeholder="Required only when changing password"
              autoComplete="current-password"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
              New Password
            </label>
            <input
              type="password"
              value={settingsForm.newPassword}
              onChange={(e) =>
                onSettingsFormChange({
                  ...settingsForm,
                  newPassword: e.target.value,
                })
              }
              className="field-input text-xs"
              placeholder="Leave blank to keep current password"
              autoComplete="new-password"
            />
          </div>
        </div>

        {settingsMsg && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              settingsMsg.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {settingsMsg.text}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-sand/40 px-3 py-2.5 text-xs">
          <span className="text-zinc-600">
            Update logo, description, contacts, and socials:
          </span>
          <Link
            href="/admin/profile"
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-accent hover:underline"
          >
            <span>Club Profile</span>
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary px-3 py-2 text-xs"
            disabled={isSaving}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary px-4 py-2 text-xs disabled:opacity-60"
            disabled={isSaving}
          >
            {isSaving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
}
