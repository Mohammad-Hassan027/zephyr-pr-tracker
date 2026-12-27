"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Plus,
  RefreshCw,
  Trash2,
} from "@/lib/icons";
import {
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
  | "theme"
  | "contacts"
  | "sponsors";

export function FestivalContentPanel() {
  const [subSection, setSubSection] = useState<SubSection>("edition");
  const [draft, setDraft] = useState<SiteConfig>(DEFAULT_ZEPHYR_2027_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Failed to save configuration");
      }
      if (data?.draft) setDraft(mergeSiteConfig(data.draft));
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
      tier: "partner",
      categoryLabel: "Festival Partner",
      logoUrl: "",
      logoAlt: "Partner logo",
      websiteUrl: "",
      contribution: "",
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
            Festival information
          </h2>
          <p className="text-xs text-zinc-500">
            Update edition details, the Zephyr theme, contacts, and sponsors. Homepage artwork and layout are handled by the developer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-3">
        {(
          [
            ["edition", "Edition details"],
            ["theme", "Zephyr theme"],
            ["contacts", `Contacts (${draft.contacts.length})`],
            ["sponsors", `Sponsors (${draft.sponsors.length})`],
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

      {/* SECTION 1: EDITION DETAILS */}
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
              Edition Number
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
          <div className="sm:col-span-2">
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Festival Dates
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
          <div className="sm:col-span-2">
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Registration Notice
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
      {/* SECTION 2: ZEPHYR THEME */}
      {subSection === "theme" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Zephyr Theme Name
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
          <div className="sm:col-span-2">
            <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
              Theme Description
            </label>
            <textarea
              rows={4}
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
      )}
      {/* SECTION 3: CONTACTS */}
      {subSection === "contacts" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-600">
              Update coordinator contact details for Zephyr {draft.edition.year}.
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
          <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">Sponsor records</h3>
              <p className="mt-1 text-xs text-zinc-600">
                Category and contribution appear on the public sponsor cards.
              </p>
            </div>
            <span className="pill-chip w-fit">{draft.sponsors.length} records</span>
            <button
              type="button"
              onClick={addSponsor}
              className="btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Plus size={13} aria-hidden="true" />
              <span>Add Sponsor</span>
            </button>
          </div>

          {draft.sponsors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-5 py-8 text-center">
              <p className="text-sm font-semibold text-zinc-800">No sponsor records yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Add a sponsor to manage its public card and links.
              </p>
              <button
                type="button"
                onClick={addSponsor}
                className="btn-secondary mt-4 px-3 py-1.5 text-xs"
              >
                Add the first sponsor
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {draft.sponsors.map((sp, idx) => (
                <article
                  key={sp.id}
                  className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm"
                >
                  <header className="flex flex-col gap-3 border-b border-zinc-200 bg-zinc-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 font-mono text-xs font-bold text-accent">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0">
                        <h4 className="truncate text-sm font-semibold text-zinc-900">
                          {sp.name || "Unnamed sponsor"}
                        </h4>
                        <p className="text-[11px] text-zinc-500">
                          {sp.categoryLabel || "Add a category label"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700">
                        <input
                          type="checkbox"
                          checked={sp.visible}
                          onChange={(e) => {
                            const next = [...draft.sponsors];
                            next[idx] = { ...next[idx], visible: e.target.checked };
                            setDraft((p) => ({ ...p, sponsors: next }));
                          }}
                          className="h-4 w-4 accent-emerald-600"
                        />
                        {sp.visible ? "Visible on site" : "Hidden from site"}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            sponsors: p.sponsors.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </header>

                  <div className="grid grid-cols-1 gap-x-4 gap-y-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
                    <label className="block min-w-0 space-y-1">
                      <span className="text-[11px] font-semibold text-zinc-600">Sponsor name</span>
                      <input
                        type="text"
                        value={sp.name}
                        placeholder="e.g. Acme Technologies"
                        onChange={(e) => {
                          const next = [...draft.sponsors];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setDraft((p) => ({ ...p, sponsors: next }));
                        }}
                        className="field-input text-xs"
                      />
                    </label>
                  <label className="block min-w-0 space-y-1">
                    <span className="text-[11px] font-semibold text-zinc-600">Category label</span>
                    <input
                      type="text"
                      value={sp.categoryLabel}
                      placeholder="e.g. Banking Partner"
                      onChange={(e) => {
                        const next = [...draft.sponsors];
                        next[idx] = { ...next[idx], categoryLabel: e.target.value };
                        setDraft((p) => ({ ...p, sponsors: next }));
                      }}
                      className="field-input text-xs"
                    />
                  </label>
                  <label className="block min-w-0 space-y-1">
                    <span className="text-[11px] font-semibold text-zinc-600">Partner tier</span>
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
                      <option value="partner">Festival Partner</option>
                      <option value="title">Title</option>
                      <option value="powered_by">Powered By</option>
                      <option value="associate">Associate</option>
                      <option value="event_partner">Event Partner</option>
                      <option value="past_partner">Past Partner</option>
                    </select>
                  </label>
                  <label className="block min-w-0 space-y-1">
                    <span className="text-[11px] font-semibold text-zinc-600">Status</span>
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
                  </label>
                  <label className="block min-w-0 space-y-1">
                    <span className="text-[11px] font-semibold text-zinc-600">Logo URL</span>
                    <input
                      type="url"
                      value={sp.logoUrl}
                      placeholder="https://… (optional)"
                      onChange={(e) => {
                        const next = [...draft.sponsors];
                        next[idx] = { ...next[idx], logoUrl: e.target.value };
                        setDraft((p) => ({ ...p, sponsors: next }));
                      }}
                      className="field-input text-xs"
                    />
                  </label>
                  <label className="block min-w-0 space-y-1">
                    <span className="text-[11px] font-semibold text-zinc-600">Logo alt text</span>
                    <input
                      type="text"
                      value={sp.logoAlt}
                      placeholder="Describe the logo"
                      onChange={(e) => {
                        const next = [...draft.sponsors];
                        next[idx] = { ...next[idx], logoAlt: e.target.value };
                        setDraft((p) => ({ ...p, sponsors: next }));
                      }}
                      className="field-input text-xs"
                    />
                  </label>
                  <label className="block min-w-0 space-y-1">
                    <span className="text-[11px] font-semibold text-zinc-600">Website URL</span>
                    <input
                      type="url"
                      value={sp.websiteUrl}
                      placeholder="https://… (optional)"
                      onChange={(e) => {
                        const next = [...draft.sponsors];
                        next[idx] = { ...next[idx], websiteUrl: e.target.value };
                        setDraft((p) => ({ ...p, sponsors: next }));
                      }}
                      className="field-input text-xs"
                    />
                  </label>
                  <label className="block min-w-0 space-y-1 xl:col-span-3">
                    <span className="text-[11px] font-semibold text-zinc-600">Contribution or public description</span>
                    <textarea
                      value={sp.contribution}
                      placeholder="Describe this partner’s contribution to the festival."
                      rows={2}
                      onChange={(e) => {
                        const next = [...draft.sponsors];
                        next[idx] = { ...next[idx], contribution: e.target.value };
                        setDraft((p) => ({ ...p, sponsors: next }));
                      }}
                      className="field-input min-h-20 resize-y text-xs"
                    />
                  </label>
                </div>
              </article>
            ))}
          </div>
          )}
        </div>
      )}

    </section>
  );
}
