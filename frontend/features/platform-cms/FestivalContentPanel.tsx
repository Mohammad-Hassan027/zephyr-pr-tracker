"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  ExternalLink,
  Plus,
  RefreshCw,
  Trash2,
} from "@/lib/icons";
import {
  CONFIRMATION_FIELDS_CHECKLIST,
  DEFAULT_ZEPHYR_2027_CONFIG,
  mergeSiteConfig,
  type ConfirmationStatus,
  type ContactGroupKey,
  type ContactRecord,
  type SiteConfig,
  type SponsorRecord,
  type SponsorTier,
} from "@/lib/site-content";

type SubSection =
  | "edition"
  | "theme_stats"
  | "contacts"
  | "sponsors"
  | "checklist";

type AuditLogItem = {
  action: string;
  editor: string;
  editorRole?: string;
  summary: string;
  timestamp: string;
};

export function FestivalContentPanel() {
  const [subSection, setSubSection] = useState<SubSection>("edition");
  const [draft, setDraft] = useState<SiteConfig>(DEFAULT_ZEPHYR_2027_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [publishedBy, setPublishedBy] = useState<string | null>(null);
  const [auditLog, setAuditLog] = useState<AuditLogItem[]>([]);
  const [changeSummary, setChangeSummary] = useState("");

  async function loadConfig() {
    setLoading(true);
    try {
      const res = await fetch("/api/site-config/admin", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Failed to load site configuration");
      }
      if (data?.draft) {
        setDraft(mergeSiteConfig(data.draft));
      }
      setPublishedAt(data?.publishedAt || null);
      setPublishedBy(data?.publishedBy || null);
      setAuditLog(Array.isArray(data?.auditLog) ? data.auditLog : []);
    } catch (err) {
      setStatusMsg({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not load festival content settings",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadConfig();
  }, []);

  async function handleSave(publishNow: boolean) {
    if (publishNow) setPublishing(true);
    else setSaving(true);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/site-config/admin", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: mergeSiteConfig(draft),
          publish: publishNow,
          summary:
            changeSummary.trim() ||
            (publishNow
              ? `Published Zephyr ${draft.edition.year} configuration`
              : `Saved Zephyr ${draft.edition.year} draft`),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Failed to save configuration");
      }
      if (data?.draft) setDraft(mergeSiteConfig(data.draft));
      setPublishedAt(data?.publishedAt || publishedAt);
      setPublishedBy(data?.publishedBy || publishedBy);
      if (Array.isArray(data?.auditLog)) setAuditLog(data.auditLog);
      setChangeSummary("");
      setStatusMsg({
        type: "success",
        text: publishNow
          ? `Zephyr ${draft.edition.year} configuration published live across public pages.`
          : "Draft saved. Preview below or click Publish Live when ready.",
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Save failed",
      });
    } finally {
      setSaving(false);
      setPublishing(false);
    }
  }

  function addContact() {
    const newContact: ContactRecord = {
      id: `contact-${Date.now()}`,
      group: "technical",
      name: "New Coordinator",
      role: "Event Lead",
      teamOrCommittee: "TSDW",
      phone: "",
      email: "tech@zephyr-tech.in",
      availability: "10:00 AM – 6:00 PM IST",
      visible: true,
      confirmationStatus: "pending_2027",
    };
    setDraft((prev) => ({
      ...prev,
      contacts: [newContact, ...prev.contacts],
    }));
  }

  function addSponsor() {
    const newSponsor: SponsorRecord = {
      id: `sponsor-${Date.now()}`,
      name: "New Partner",
      tier: "associate",
      categoryLabel: `${draft.edition.year} Partner`,
      logoUrl: "",
      logoAlt: "Partner logo",
      websiteUrl: "",
      contribution: "Official festival partner",
      editionYear: draft.edition.year,
      confirmationStatus: "confirmed_2027",
      visible: true,
    };
    setDraft((prev) => ({
      ...prev,
      sponsors: [newSponsor, ...prev.sponsors],
    }));
  }

  if (loading) {
    return (
      <section className="surface-card flex items-center justify-center gap-2 p-10 text-xs text-zinc-500">
        <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
        <span>Loading festival edition CMS…</span>
      </section>
    );
  }

  return (
    <section className="surface-card space-y-6 p-4 sm:p-6">
      {/* Header & Actions */}
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill-accent">Festival Edition CMS</span>
            <span className="pill-chip">
              Active Year: {draft.edition.year} ({draft.edition.editionNumber})
            </span>
          </div>
          <h2 className="mt-2 text-base font-bold text-zinc-900">
            Year-Aware Content, Contacts, Theme &amp; Sponsors
          </h2>
          <p className="text-xs text-zinc-500">
            Update all year-sensitive content for Home, About, Contact, and Sponsors without modifying code.
            {publishedAt && (
              <span className="ml-1 font-mono text-zinc-600">
                Last published {new Date(publishedAt).toLocaleString()} by{" "}
                {publishedBy || "organizer"}.
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen((p) => !p)}
            className="btn-secondary px-3 py-2 text-xs"
          >
            {previewOpen ? "Hide Draft Preview" : "Preview Draft"}
          </button>
          <button
            type="button"
            disabled={saving || publishing}
            onClick={() => void handleSave(false)}
            className="btn-secondary px-3.5 py-2 text-xs"
          >
            {saving ? "Saving…" : "Save Draft"}
          </button>
          <button
            type="button"
            disabled={saving || publishing}
            onClick={() => void handleSave(true)}
            className="btn-brand px-4 py-2 text-xs font-bold"
          >
            <Check size={14} aria-hidden="true" />
            <span>{publishing ? "Publishing…" : "Publish Live"}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role={statusMsg.type === "error" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            statusMsg.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-800"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Draft Inline Preview Banner */}
      {previewOpen && (
        <div className="rounded-xl border-2 border-ink bg-canvas p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="pill-accent">Unpublished Draft Preview</span>
            <div className="flex flex-wrap gap-2 text-xs">
              <Link href="/" target="_blank" className="inline-flex items-center gap-1 font-mono font-semibold text-accent hover:underline">
                <span>Live Home</span>
                <ExternalLink size={11} aria-hidden="true" />
              </Link>
              <Link href="/about" target="_blank" className="inline-flex items-center gap-1 font-mono font-semibold text-accent hover:underline">
                <span>Live About</span>
                <ExternalLink size={11} aria-hidden="true" />
              </Link>
              <Link href="/contact" target="_blank" className="inline-flex items-center gap-1 font-mono font-semibold text-accent hover:underline">
                <span>Live Contact</span>
                <ExternalLink size={11} aria-hidden="true" />
              </Link>
              <Link href="/sponsors" target="_blank" className="inline-flex items-center gap-1 font-mono font-semibold text-accent hover:underline">
                <span>Live Sponsors</span>
                <ExternalLink size={11} aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-ink/20 bg-white p-3 text-xs">
              <p className="font-mono text-[10px] uppercase text-zinc-500">Hero</p>
              <p className="mt-1 font-display text-lg font-bold text-ink">{draft.hero.title}</p>
              <p className="text-zinc-600">{draft.edition.datesSummary}</p>
            </div>
            <div className="rounded-lg border border-ink/20 bg-white p-3 text-xs">
              <p className="font-mono text-[10px] uppercase text-zinc-500">Theme</p>
              <p className="mt-1 font-bold text-ink">{draft.theme.name}</p>
              <p className="text-zinc-600 line-clamp-2">{draft.theme.shortDescription}</p>
            </div>
            <div className="rounded-lg border border-ink/20 bg-white p-3 text-xs">
              <p className="font-mono text-[10px] uppercase text-zinc-500">Directory Totals</p>
              <p className="mt-1 font-mono font-bold text-ink">
                {draft.contacts.filter((c) => c.visible).length} visible contacts ·{" "}
                {draft.sponsors.filter((s) => s.visible && s.confirmationStatus === "confirmed_2027").length} confirmed sponsors
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-3">
        {(
          [
            ["edition", "Edition, Hero & Dates"],
            ["theme_stats", "Theme, Stats & Venue"],
            ["contacts", `Contacts (${draft.contacts.length})`],
            ["sponsors", `Sponsors (${draft.sponsors.length})`],
            ["checklist", "2027 Sign-Off & Audit"],
          ] as Array<[SubSection, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubSection(key)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              subSection === key
                ? "border-ink bg-ink text-white"
                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Audit summary input */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label
          htmlFor="cms-change-summary"
          className="shrink-0 font-mono text-[10px] font-bold uppercase text-zinc-500"
        >
          Audit Note:
        </label>
        <input
          id="cms-change-summary"
          type="text"
          value={changeSummary}
          onChange={(e) => setChangeSummary(e.target.value)}
          placeholder="Optional note for audit trail (e.g., Confirmed 2027 dates and Title Sponsor)"
          className="field-input text-xs"
        />
      </div>

      {/* SECTION 1: EDITION & HERO */}
      {subSection === "edition" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Festival Year
            </label>
            <input
              type="number"
              value={draft.edition.year}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  edition: {
                    ...prev.edition,
                    year: Number(e.target.value) || 2027,
                  },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Edition Number (e.g. 22nd)
            </label>
            <input
              type="text"
              value={draft.edition.editionNumber}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  edition: { ...prev.edition, editionNumber: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Dates Summary
            </label>
            <input
              type="text"
              value={draft.edition.datesSummary}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  edition: { ...prev.edition, datesSummary: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Countdown Target ISO (blank = TBA notice)
            </label>
            <input
              type="text"
              placeholder="e.g. 2027-02-18T09:00:00+05:30"
              value={draft.countdown.targetIso}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  countdown: { ...prev.countdown, targetIso: e.target.value },
                }))
              }
              className="field-input font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Prize Pool Headline
            </label>
            <input
              type="text"
              value={draft.edition.prizePoolHeadline}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  edition: { ...prev.edition, prizePoolHeadline: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Published Event Count Label
            </label>
            <input
              type="text"
              value={draft.edition.eventCountLabel}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  edition: { ...prev.edition, eventCountLabel: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Published Chapter Count Label
            </label>
            <input
              type="text"
              value={draft.edition.chapterCountLabel}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  edition: { ...prev.edition, chapterCountLabel: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Copyright Range (e.g. 2004–2027)
            </label>
            <input
              type="text"
              value={draft.edition.copyrightRange}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  edition: { ...prev.edition, copyrightRange: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Hero Title
            </label>
            <input
              type="text"
              value={draft.hero.title}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, title: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Official Logo Asset URL (optional)
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={draft.hero.logoAssetUrl}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, logoAssetUrl: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Hero Subtitle
            </label>
            <textarea
              rows={2}
              value={draft.hero.subtitle}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, subtitle: e.target.value },
                }))
              }
              className="field-input text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Registration Deadline / Notice Banner
            </label>
            <input
              type="text"
              value={draft.registrationNotice}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  registrationNotice: e.target.value,
                }))
              }
              className="field-input text-xs"
            />
          </div>
        </div>
      )}

      {/* SECTION 2: THEME, STATS & VENUE */}
      {subSection === "theme_stats" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
                Theme Name
              </label>
              <input
                type="text"
                value={draft.theme.name}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    theme: { ...prev.theme, name: e.target.value },
                  }))
                }
                className="field-input text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
                Theme Status
              </label>
              <select
                value={draft.theme.confirmationStatus}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    theme: {
                      ...prev.theme,
                      confirmationStatus: e.target.value as ConfirmationStatus,
                    },
                  }))
                }
                className="field-input text-xs"
              >
                <option value="pending_2027">Pending 2027 Sign-off</option>
                <option value="confirmed_2027">Confirmed 2027</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
                Theme Long Description
              </label>
              <textarea
                rows={3}
                value={draft.theme.longDescription}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    theme: { ...prev.theme, longDescription: e.target.value },
                  }))
                }
                className="field-input text-xs"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-zinc-200 pt-4">
            <h3 className="font-mono text-xs font-bold uppercase text-zinc-700">
              Statistic Cards
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {draft.stats.map((stat, idx) => (
                <div
                  key={stat.id}
                  className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={stat.label}
                      onChange={(e) => {
                        const next = [...draft.stats];
                        next[idx] = { ...next[idx], label: e.target.value };
                        setDraft((p) => ({ ...p, stats: next }));
                      }}
                      placeholder="Label"
                      className="field-input text-xs"
                    />
                    <input
                      type="text"
                      value={
                        stat.id === "events-count" || stat.id === "chapters-count"
                          ? "Live"
                          : stat.value
                      }
                      readOnly={
                        stat.id === "events-count" || stat.id === "chapters-count"
                      }
                      onChange={(e) => {
                        if (
                          stat.id === "events-count" ||
                          stat.id === "chapters-count"
                        ) {
                          return;
                        }
                        const next = [...draft.stats];
                        next[idx] = { ...next[idx], value: e.target.value };
                        setDraft((p) => ({ ...p, stats: next }));
                      }}
                      placeholder="Value"
                      className="field-input font-mono text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={stat.helper}
                    onChange={(e) => {
                      const next = [...draft.stats];
                      next[idx] = { ...next[idx], helper: e.target.value };
                      setDraft((p) => ({ ...p, stats: next }));
                    }}
                    placeholder="Helper caption"
                    className="field-input text-xs"
                  />
                </div>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500">
              Published event and chapter values are calculated from the live public directory and cannot be manually overridden.
            </p>
          </div>

          <div className="space-y-3 border-t border-zinc-200 pt-4">
            <label className="flex items-center gap-2 text-xs font-medium text-zinc-800">
              <input
                type="checkbox"
                checked={draft.institution.accreditationConfirmed}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    institution: {
                      ...prev.institution,
                      accreditationConfirmed: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 rounded border-zinc-300"
              />
              <span>
                Display TCET accreditation/affiliation statement publicly (confirm wording below)
              </span>
            </label>
            <textarea
              rows={2}
              value={draft.institution.accreditationNote}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  institution: {
                    ...prev.institution,
                    accreditationNote: e.target.value,
                  },
                }))
              }
              className="field-input text-xs"
            />
          </div>
        </div>
      )}

      {/* SECTION 3: CONTACTS */}
      {subSection === "contacts" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-600">
              Add verified 2027 coordinator phone numbers and toggle card visibility.
            </p>
            <button
              type="button"
              onClick={addContact}
              className="btn-primary px-3 py-1.5 text-xs"
            >
              <Plus size={13} aria-hidden="true" />
              <span>Add Contact</span>
            </button>
          </div>

          <div className="max-h-[32rem] space-y-3 overflow-y-auto pr-1">
            {draft.contacts.map((c, idx) => (
              <div
                key={c.id}
                className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 sm:grid-cols-6"
              >
                <select
                  value={c.group}
                  onChange={(e) => {
                    const next = [...draft.contacts];
                    next[idx] = {
                      ...next[idx],
                      group: e.target.value as ContactGroupKey,
                    };
                    setDraft((p) => ({ ...p, contacts: next }));
                  }}
                  className="field-input text-xs"
                >
                  <option value="technical">Technical</option>
                  <option value="registration">Registration</option>
                  <option value="outreach">Outreach</option>
                  <option value="professional_body">Professional Body</option>
                  <option value="committee">Committee</option>
                  <option value="venue_support">Venue Support</option>
                  <option value="general">General</option>
                </select>
                <input
                  type="text"
                  value={c.name}
                  placeholder="Name"
                  onChange={(e) => {
                    const next = [...draft.contacts];
                    next[idx] = { ...next[idx], name: e.target.value };
                    setDraft((p) => ({ ...p, contacts: next }));
                  }}
                  className="field-input text-xs"
                />
                <input
                  type="text"
                  value={c.teamOrCommittee}
                  placeholder="Committee"
                  onChange={(e) => {
                    const next = [...draft.contacts];
                    next[idx] = { ...next[idx], teamOrCommittee: e.target.value };
                    setDraft((p) => ({ ...p, contacts: next }));
                  }}
                  className="field-input text-xs"
                />
                <input
                  type="text"
                  value={c.phone}
                  placeholder="+91 Phone"
                  onChange={(e) => {
                    const next = [...draft.contacts];
                    next[idx] = { ...next[idx], phone: e.target.value };
                    setDraft((p) => ({ ...p, contacts: next }));
                  }}
                  className="field-input font-mono text-xs"
                />
                <input
                  type="email"
                  value={c.email}
                  placeholder="Email"
                  onChange={(e) => {
                    const next = [...draft.contacts];
                    next[idx] = { ...next[idx], email: e.target.value };
                    setDraft((p) => ({ ...p, contacts: next }));
                  }}
                  className="field-input text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1 text-[11px] font-medium">
                    <input
                      type="checkbox"
                      checked={c.visible}
                      onChange={(e) => {
                        const next = [...draft.contacts];
                        next[idx] = { ...next[idx], visible: e.target.checked };
                        setDraft((p) => ({ ...p, contacts: next }));
                      }}
                    />
                    Visible
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove ${c.name}`}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        contacts: p.contacts.filter((_, i) => i !== idx),
                      }))
                    }
                    className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 4: SPONSORS */}
      {subSection === "sponsors" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-600">
              Confirm 2027 sponsors or archive historical partners cleanly.
            </p>
            <button
              type="button"
              onClick={addSponsor}
              className="btn-primary px-3 py-1.5 text-xs"
            >
              <Plus size={13} aria-hidden="true" />
              <span>Add Sponsor</span>
            </button>
          </div>

          <div className="max-h-[32rem] space-y-3 overflow-y-auto pr-1">
            {draft.sponsors.map((sp, idx) => (
              <div
                key={sp.id}
                className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 sm:grid-cols-6"
              >
                <input
                  type="text"
                  value={sp.name}
                  placeholder="Sponsor name"
                  onChange={(e) => {
                    const next = [...draft.sponsors];
                    next[idx] = { ...next[idx], name: e.target.value };
                    setDraft((p) => ({ ...p, sponsors: next }));
                  }}
                  className="field-input text-xs"
                />
                <select
                  value={sp.tier}
                  onChange={(e) => {
                    const next = [...draft.sponsors];
                    next[idx] = {
                      ...next[idx],
                      tier: e.target.value as SponsorTier,
                    };
                    setDraft((p) => ({ ...p, sponsors: next }));
                  }}
                  className="field-input text-xs"
                >
                  <option value="title">Title</option>
                  <option value="powered_by">Powered By</option>
                  <option value="associate">Associate</option>
                  <option value="event_partner">Event Partner</option>
                  <option value="past_partner">Past Partner</option>
                </select>
                <select
                  value={sp.confirmationStatus}
                  onChange={(e) => {
                    const next = [...draft.sponsors];
                    next[idx] = {
                      ...next[idx],
                      confirmationStatus: e.target.value as ConfirmationStatus,
                    };
                    setDraft((p) => ({ ...p, sponsors: next }));
                  }}
                  className="field-input text-xs"
                >
                  <option value="confirmed_2027">Confirmed 2027</option>
                  <option value="pending_2027">Pending 2027</option>
                  <option value="historical_2026">Historical (2026 Archive)</option>
                </select>
                <input
                  type="url"
                  value={sp.logoUrl}
                  placeholder="Logo URL (optional)"
                  onChange={(e) => {
                    const next = [...draft.sponsors];
                    next[idx] = { ...next[idx], logoUrl: e.target.value };
                    setDraft((p) => ({ ...p, sponsors: next }));
                  }}
                  className="field-input text-xs"
                />
                <input
                  type="url"
                  value={sp.websiteUrl}
                  placeholder="Website URL"
                  onChange={(e) => {
                    const next = [...draft.sponsors];
                    next[idx] = { ...next[idx], websiteUrl: e.target.value };
                    setDraft((p) => ({ ...p, sponsors: next }));
                  }}
                  className="field-input text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1 text-[11px] font-medium">
                    <input
                      type="checkbox"
                      checked={sp.visible}
                      onChange={(e) => {
                        const next = [...draft.sponsors];
                        next[idx] = { ...next[idx], visible: e.target.checked };
                        setDraft((p) => ({ ...p, sponsors: next }));
                      }}
                    />
                    Visible
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove ${sp.name}`}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        sponsors: p.sponsors.filter((_, i) => i !== idx),
                      }))
                    }
                    className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 5: 2027 CONFIRMATION CHECKLIST & AUDIT TRAIL */}
      {subSection === "checklist" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="font-mono text-xs font-bold uppercase text-zinc-700">
              Fields Requiring Official 2027 Confirmation
            </h3>
            <div className="space-y-2">
              {CONFIRMATION_FIELDS_CHECKLIST.map((item) => (
                <div
                  key={item.field}
                  className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs"
                >
                  <p className="font-mono text-[10px] font-bold uppercase text-amber-900">
                    {item.area}
                  </p>
                  <p className="mt-0.5 font-semibold text-zinc-900">{item.field}</p>
                  <p className="mt-0.5 text-amber-800">{item.status}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-mono text-xs font-bold uppercase text-zinc-700">
              Content Change Audit Trail
            </h3>
            {auditLog.length === 0 ? (
              <p className="rounded-lg border border-dashed border-zinc-200 p-4 text-xs text-zinc-500">
                No CMS changes recorded in the database yet. Save a draft or publish to record your first audit entry.
              </p>
            ) : (
              <div className="space-y-2">
                {auditLog.map((entry, idx) => (
                  <div
                    key={`${entry.timestamp}-${idx}`}
                    className="rounded-lg border border-zinc-200 bg-white p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="pill-chip">{entry.action}</span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-zinc-900">{entry.summary}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                      Editor: {entry.editor} ({entry.editorRole || "organizer"})
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
