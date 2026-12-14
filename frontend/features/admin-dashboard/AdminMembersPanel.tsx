"use client";

import { useMemo, useState } from "react";
import { Plus, Search } from "@/lib/icons";
import type { ClubInfo, Member } from "./admin-dashboard.types";

interface AdminMembersPanelProps {
  club: ClubInfo | null;
  members: Member[];
  newPin: { code: string; pin: string } | null;
  onDismissNewPin: () => void;
  copiedMemberCode: string | null;
  siteUrl: string;
  onOpenCreateMember: () => void;
  onOpenEditMember: (m: Member) => void;
  onResetPin: (m: Member) => void;
  onDeleteMember: (m: Member) => void;
  onCopyMemberLink: (code: string, link: string) => void;
}

export function AdminMembersPanel({
  club,
  members,
  newPin,
  onDismissNewPin,
  copiedMemberCode,
  siteUrl,
  onOpenCreateMember,
  onOpenEditMember,
  onResetPin,
  onDeleteMember,
  onCopyMemberLink,
}: AdminMembersPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q),
    );
  }, [members, searchQuery]);

  return (
    <section className="surface-card space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-zinc-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="pill-chip">PR Access</span>
          <h2 className="mt-1.5 text-sm font-semibold uppercase tracking-wider text-zinc-900">
            PR Team Roster ({members.length})
          </h2>
          <p className="text-xs text-zinc-500">
            Manage PR referral codes, share tracking links, and issue or reset login PINs.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateMember}
          className="btn-primary shrink-0 px-3.5 py-2 text-xs font-medium"
        >
          <Plus size={14} className="shrink-0" aria-hidden="true" />
          Onboard PR Member
        </button>
      </div>

      {newPin && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-brand-200 bg-brand-50/70 p-3.5 text-xs text-zinc-800">
          <div className="space-y-1">
            <p className="font-semibold text-brand-900">
              Member Created Successfully
            </p>
            <p className="break-words">
              Share credentials with{" "}
              <strong className="font-mono">{newPin.code}</strong> — they sign in at{" "}
              <code className="rounded border border-brand-200 bg-white px-1.5 py-0.5 font-mono text-xs">
                /pr
              </code>{" "}
              with code <strong className="font-mono">{newPin.code}</strong> and PIN{" "}
              <strong className="font-mono text-brand-700">{newPin.pin}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onDismissNewPin}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-brand-100 hover:text-zinc-700"
            aria-label="Dismiss new member credentials"
          >
            ✕
          </button>
        </div>
      )}

      {members.length > 4 && (
        <div className="relative max-w-sm">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter PR members by name or code…"
            className="field-input pl-8 text-xs"
            aria-label="Filter PR members"
          />
        </div>
      )}

      {members.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 p-8 text-center space-y-3">
          <p className="text-xs text-zinc-500">
            No PR members registered yet. Add a member to generate a referral code and login PIN.
          </p>
          <button
            type="button"
            onClick={onOpenCreateMember}
            className="btn-primary px-4 py-2 text-xs"
          >
            <Plus size={14} aria-hidden="true" />
            Add First PR Member
          </button>
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-400">
          No PR members match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMembers.map((m) => {
            const link = club
              ? `${siteUrl}/register/${club.slug}?ref=${m.code}`
              : `${siteUrl}/register?ref=${m.code}`;
            return (
              <div
                key={m.code}
                className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/60 p-4 transition hover:border-zinc-300"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="min-w-0 break-words text-sm font-bold text-zinc-900">
                    {m.name}{" "}
                    <span className="ml-1 inline-flex max-w-full break-all rounded border border-brand-200/60 bg-brand-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-brand-700">
                      {m.code}
                    </span>
                  </p>
                  <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3 sm:flex sm:shrink-0 sm:items-center">
                    <button
                      type="button"
                      onClick={() => onOpenEditMember(m)}
                      className="btn-secondary px-2.5 py-2 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetPin(m)}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-xs font-medium text-amber-700 transition hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                    >
                      Reset PIN
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMember(m)}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2 rounded-lg border border-zinc-200/80 bg-white px-3 py-2 text-xs min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between">
                  <span className="min-w-0 break-all font-mono text-[11px] text-zinc-500">
                    {link}
                  </span>
                  <button
                    type="button"
                    className={`inline-flex min-h-10 shrink-0 items-center justify-center rounded px-2.5 py-2 font-mono text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                      copiedMemberCode === m.code
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                    }`}
                    onClick={() => onCopyMemberLink(m.code, link)}
                  >
                    {copiedMemberCode === m.code ? "✓ Copied" : "Copy Link"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
