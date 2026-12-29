"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import { CloudinaryImageField } from "@/components/admin/CloudinaryImageField";
import {
  AlertTriangle,
  Building2,
  Check,
  ChevronLeft,
  ExternalLink,
  Globe,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
} from "@/lib/icons";
import {
  CHAPTER_CATEGORIES,
  clubToProfileForm,
  getClubMonogram,
  hasAnySocialLink,
  normalizeSafeExternalUrl,
  profileFormToPayload,
  validateClubProfileForm,
  type ClubProfileCategory,
  type ClubProfileFormState,
} from "@/lib/club-profile";

type AdminClubResponse = {
  _id?: string;
  name: string;
  slug: string;
  email: string;
  status?: string;
  shortName?: string;
  logoUrl?: string;
  description?: string;
  category?: string;
  institution?: string;
  socialLinks?: {
    instagram?: string;
    linkedin?: string;
    website?: string;
  };
  contactName?: string;
  contactRole?: string;
  contactPhone?: string;
  contactEmail?: string;
  registrationRules?: string;
  published?: boolean;
};

export function AdminClubProfilePage() {
  const queryClient = useQueryClient();

  const {
    data: club,
    isLoading,
    isError,
    refetch,
  } = useQuery<AdminClubResponse>({
    queryKey: ["admin-club"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/admin/club", { signal, cache: "no-store" });
      if (!res.ok) {
        throw new Error("Failed to load club profile");
      }
      return (await res.json()) as AdminClubResponse;
    },
  });

  const { data: events = [] } = useQuery<Array<{ _id?: string; status?: string }>>({
    queryKey: ["admin-events"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/admin/events", { signal });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
  });

  const [form, setForm] = useState<ClubProfileFormState>(() => clubToProfileForm(null));
  const [baseline, setBaseline] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof ClubProfileFormState, string>>
  >({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!club) return;
    const initial = clubToProfileForm(club);
    const serialized = JSON.stringify(initial);
    setForm(initial);
    setBaseline(serialized);
    setFieldErrors({});
  }, [club]);

  const isDirty = useMemo(
    () => Boolean(baseline) && JSON.stringify(form) !== baseline,
    [baseline, form],
  );

  function updateField<K extends keyof ClubProfileFormState>(
    key: K,
    value: ClubProfileFormState[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFeedback(null);
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  function handleReset() {
    if (!club) return;
    const initial = clubToProfileForm(club);
    setForm(initial);
    setFieldErrors({});
    setFeedback(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const validation = validateClubProfileForm(form);
    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      setFeedback({
        type: "error",
        text:
          Object.values(validation.fieldErrors)[0] ||
          "Please fix the highlighted profile fields.",
      });
      return;
    }

    setSaving(true);
    try {
      const payload = profileFormToPayload(form);
      const res = await fetch("/api/admin/club/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: body?.error || "Could not save club profile changes.",
        });
        return;
      }

      const nextClub = (body?.club as AdminClubResponse | undefined) ?? {
        ...club,
        ...payload,
      };
      const synced = clubToProfileForm(nextClub);
      setForm(synced);
      setBaseline(JSON.stringify(synced));
      setFieldErrors({});
      setFeedback({
        type: "success",
        text: synced.published
          ? "Club profile saved and live public page cache refreshed."
          : "Club profile saved. Your chapter is currently hidden from the public directory.",
      });

      queryClient.setQueryData(["admin-club"], nextClub);
      queryClient.invalidateQueries({ queryKey: ["admin-club"] });
      queryClient.invalidateQueries({ queryKey: ["clubs-directory"] });
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while saving club profile. Please try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  const previewLogoUrl = normalizeSafeExternalUrl(form.logoUrl);
  const previewWebsite = normalizeSafeExternalUrl(form.website);
  const previewInstagram = normalizeSafeExternalUrl(form.instagram);
  const previewLinkedin = normalizeSafeExternalUrl(form.linkedin);
  const hasPreviewSocials = hasAnySocialLink({
    website: previewWebsite,
    instagram: previewInstagram,
    linkedin: previewLinkedin,
  });
  const liveProfileHref = club?.slug
    ? `/clubs/${encodeURIComponent(club.slug)}`
    : null;
  const openEventCount = events.filter((ev) => ev.status === "open").length;

  return (
    <>
      <Header showNav />
      <main id="main-content" className="page-shell space-y-6">
        {/* Top Header Card */}
        <section className="surface-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/admin"
                className="inline-flex items-center gap-1 font-mono text-xs font-medium text-zinc-500 transition hover:text-ink"
              >
                <ChevronLeft size={13} aria-hidden="true" />
                <span>Admin Control Center</span>
              </Link>
              <span aria-hidden="true" className="text-zinc-300">
                /
              </span>
              <span className="pill-accent">Club Profile</span>
              {club && (
                <span
                  className={form.published ? "badge-approved" : "badge-pending"}
                >
                  {form.published ? "Published" : "Hidden"}
                </span>
              )}
              {isDirty && (
                <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-800">
                  Unsaved changes
                </span>
              )}
            </div>
            <h1 className="page-title">
              {club ? `${club.name} Profile` : "Club Profile"}
            </h1>
            <p className="page-subtitle">
              Manage how your chapter appears across the public directory, event pages, and registration forms.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            {liveProfileHref && (
              <Link
                href={liveProfileHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary px-3.5 py-2 text-xs"
              >
                <span>View Live Profile</span>
                <ExternalLink size={13} aria-hidden="true" />
              </Link>
            )}
            <button
              type="submit"
              form="club-profile-form"
              disabled={saving || isLoading || !club || !isDirty}
              className="btn-brand px-4 py-2 text-xs font-bold"
            >
              <Check size={14} aria-hidden="true" />
              <span>{saving ? "Saving…" : "Save Profile"}</span>
            </button>
          </div>
        </section>

        {isLoading ? (
          <section className="surface-card flex items-center justify-center gap-2 p-12 text-xs text-zinc-500">
            <RefreshCw size={15} className="animate-spin" aria-hidden="true" />
            <span>Loading club profile…</span>
          </section>
        ) : isError || !club ? (
          <section className="surface-card flex flex-col items-center gap-3 p-12 text-center">
            <AlertTriangle size={22} className="text-rose-600" aria-hidden="true" />
            <p className="text-sm font-bold text-ink">
              Could not load your club profile.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Retry
            </button>
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            {/* Left 2 Columns: Edit Form */}
            <form
              id="club-profile-form"
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-6 xl:col-span-2"
              noValidate
            >
              {feedback && (
                <div
                  role={feedback.type === "error" ? "alert" : "status"}
                  className={`rounded-lg border px-4 py-3 text-xs font-medium ${
                    feedback.type === "success"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-rose-300 bg-rose-50 text-rose-800"
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {/* Identity & Branding */}
              <section className="surface-card space-y-4 p-5 sm:p-6">
                <div className="border-b border-zinc-200 pb-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                    Identity &amp; Branding
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Core name, chapter code, category, logo, and summary shown at the top of your public page.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="club-name"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Club / Chapter Name *
                    </label>
                    <input
                      id="club-name"
                      required
                      maxLength={160}
                      value={form.name}
                      onChange={(e) => updateField("name", e.target.value)}
                      className="field-input text-sm"
                      placeholder="Computer Society of India (CSI – TCET)"
                    />
                    {fieldErrors.name && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="club-short-name"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Short Name / Chapter Code
                    </label>
                    <input
                      id="club-short-name"
                      maxLength={40}
                      value={form.shortName}
                      onChange={(e) => updateField("shortName", e.target.value)}
                      className="field-input text-sm"
                      placeholder="CSI"
                    />
                    {fieldErrors.shortName && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.shortName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="club-category"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Category
                    </label>
                    <select
                      id="club-category"
                      value={form.category}
                      onChange={(e) =>
                        updateField(
                          "category",
                          e.target.value as ClubProfileCategory,
                        )
                      }
                      className="field-input text-sm"
                    >
                      {CHAPTER_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="club-institution"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Institution / Campus
                    </label>
                    <input
                      id="club-institution"
                      maxLength={200}
                      value={form.institution}
                      onChange={(e) => updateField("institution", e.target.value)}
                      className="field-input text-sm"
                      placeholder="Thakur College of Engineering and Technology, Mumbai"
                    />
                    {fieldErrors.institution && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.institution}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <CloudinaryImageField
                      assetType="club-logo"
                      label="Chapter Logo"
                      value={form.logoUrl}
                      onChange={(value) => updateField("logoUrl", value)}
                      placeholder="https://… (or upload a logo image)"
                      previewAlt={`${form.name || "Club"} logo preview`}
                      showPreview
                    />
                    {fieldErrors.logoUrl && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.logoUrl}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        htmlFor="club-description"
                        className="text-[11px] font-semibold text-zinc-600"
                      >
                        About Your Chapter
                      </label>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {form.description.length} / 2000
                      </span>
                    </div>
                    <textarea
                      id="club-description"
                      rows={4}
                      maxLength={2000}
                      value={form.description}
                      onChange={(e) => updateField("description", e.target.value)}
                      className="field-input min-h-[110px] text-sm leading-relaxed"
                      placeholder="Describe your chapter's mission, flagship competitions, workshops, and community."
                    />
                    {fieldErrors.description && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.description}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* Organizer Desk & Guidelines */}
              <section className="surface-card space-y-4 p-5 sm:p-6">
                <div className="border-b border-zinc-200 pb-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                    Organizer Desk &amp; Guidelines
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Help participants reach your coordinator team and understand chapter-wide rules.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="club-contact-name"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Coordinator Name
                    </label>
                    <input
                      id="club-contact-name"
                      maxLength={120}
                      value={form.contactName}
                      onChange={(e) => updateField("contactName", e.target.value)}
                      className="field-input text-sm"
                      placeholder="Aarav Mehta"
                    />
                    {fieldErrors.contactName && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.contactName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="club-contact-role"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Coordinator Role
                    </label>
                    <input
                      id="club-contact-role"
                      maxLength={120}
                      value={form.contactRole}
                      onChange={(e) => updateField("contactRole", e.target.value)}
                      className="field-input text-sm"
                      placeholder="Chapter Chairperson"
                    />
                    {fieldErrors.contactRole && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.contactRole}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="club-contact-email"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Public Contact Email
                    </label>
                    <input
                      id="club-contact-email"
                      type="email"
                      value={form.contactEmail}
                      onChange={(e) => updateField("contactEmail", e.target.value)}
                      className="field-input text-sm"
                      placeholder="chapter@zephyr-tech.in"
                    />
                    {fieldErrors.contactEmail && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.contactEmail}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="club-contact-phone"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Public Contact Phone
                    </label>
                    <input
                      id="club-contact-phone"
                      type="tel"
                      maxLength={40}
                      value={form.contactPhone}
                      onChange={(e) => updateField("contactPhone", e.target.value)}
                      className="field-input text-sm"
                      placeholder="+91 98765 43210"
                    />
                    {fieldErrors.contactPhone && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.contactPhone}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        htmlFor="club-rules"
                        className="text-[11px] font-semibold text-zinc-600"
                      >
                        Participation Guidelines / Registration Rules
                      </label>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {form.registrationRules.length} / 2000
                      </span>
                    </div>
                    <textarea
                      id="club-rules"
                      rows={3}
                      maxLength={2000}
                      value={form.registrationRules}
                      onChange={(e) =>
                        updateField("registrationRules", e.target.value)
                      }
                      className="field-input min-h-[90px] text-sm leading-relaxed"
                      placeholder="Carry college ID card. Team members should register under the same team name."
                    />
                    {fieldErrors.registrationRules && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.registrationRules}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* Social Links */}
              <section className="surface-card space-y-4 p-5 sm:p-6">
                <div className="border-b border-zinc-200 pb-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                    Online &amp; Social Links
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Use full <code className="rounded bg-zinc-100 px-1 font-mono text-[11px]">https://</code> URLs so links stay safe and clickable.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="club-website"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Website URL
                    </label>
                    <input
                      id="club-website"
                      type="url"
                      value={form.website}
                      onChange={(e) => updateField("website", e.target.value)}
                      className="field-input text-xs"
                      placeholder="https://example.org"
                    />
                    {fieldErrors.website && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.website}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="club-instagram"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      Instagram URL
                    </label>
                    <input
                      id="club-instagram"
                      type="url"
                      value={form.instagram}
                      onChange={(e) => updateField("instagram", e.target.value)}
                      className="field-input text-xs"
                      placeholder="https://instagram.com/..."
                    />
                    {fieldErrors.instagram && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.instagram}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="club-linkedin"
                      className="mb-1 block text-[11px] font-semibold text-zinc-600"
                    >
                      LinkedIn URL
                    </label>
                    <input
                      id="club-linkedin"
                      type="url"
                      value={form.linkedin}
                      onChange={(e) => updateField("linkedin", e.target.value)}
                      className="field-input text-xs"
                      placeholder="https://linkedin.com/company/..."
                    />
                    {fieldErrors.linkedin && (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {fieldErrors.linkedin}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* Visibility & Save Bar */}
              <section className="surface-card space-y-4 p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                      Directory Visibility
                    </h2>
                    <p className="text-xs text-zinc-600">
                      When enabled, your chapter profile is listed publicly at{" "}
                      <code className="rounded bg-sand px-1.5 py-0.5 font-mono text-[11px] text-ink">
                        /clubs/{club.slug}
                      </code>
                      .
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 shrink-0 rounded-lg border border-ink/20 bg-canvas px-3 py-2 text-xs font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={form.published}
                      onChange={(e) => updateField("published", e.target.checked)}
                      className="h-4 w-4 rounded border-ink accent-[#E14D2A]"
                    />
                    <span>{form.published ? "Published" : "Hidden"}</span>
                  </label>
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-zinc-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-[11px] text-zinc-500">
                    Account email:{" "}
                    <span className="font-mono font-medium text-ink">
                      {club.email}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!isDirty || saving}
                      onClick={handleReset}
                      className="btn-secondary px-3.5 py-2 text-xs"
                    >
                      Discard Changes
                    </button>
                    <button
                      type="submit"
                      disabled={saving || !isDirty}
                      className="btn-brand px-5 py-2 text-xs font-bold"
                    >
                      <Check size={14} aria-hidden="true" />
                      <span>{saving ? "Saving…" : "Save Profile"}</span>
                    </button>
                  </div>
                </div>
              </section>
            </form>

            {/* Right Column: Live Public Card Preview */}
            <aside className="space-y-4">
              <div className="xl:sticky xl:top-20 space-y-4">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-zinc-500">
                    Live Public Preview
                  </p>
                  <span className="font-mono text-[10px] text-zinc-500">
                    /clubs/{club.slug}
                  </span>
                </div>

                <article className="brutal-card space-y-4 bg-card p-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="pill-accent">{form.category}</span>
                    {form.institution && (
                      <span className="pill-chip inline-flex items-center gap-1 text-[10px]">
                        <Building2 size={10} aria-hidden="true" />
                        <span className="truncate max-w-[14rem]">
                          {form.institution}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-start gap-3">
                    {previewLogoUrl ? (
                      <img
                        src={previewLogoUrl}
                        alt="Chapter logo preview"
                        className="h-14 w-14 shrink-0 rounded-xl border-2 border-ink bg-white object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-sand font-display text-base font-extrabold text-ink">
                        {getClubMonogram(form.shortName, form.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="break-words font-display text-lg font-extrabold leading-tight text-ink">
                        {form.name.trim() || "Your Club Name"}
                      </h3>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                        Code: {form.shortName.trim() || club.slug.toUpperCase()}
                      </p>
                    </div>
                  </div>

                  <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-700">
                    {form.description.trim() ||
                      "Add a description so participants know what your chapter builds, hosts, and celebrates."}
                  </p>

                  <dl className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-ink/15 bg-canvas p-2.5">
                      <dt className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        Total Events
                      </dt>
                      <dd className="font-display text-lg font-extrabold text-ink">
                        {events.length}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5">
                      <dt className="font-mono text-[9px] font-bold uppercase text-emerald-800">
                        Open Now
                      </dt>
                      <dd className="font-display text-lg font-extrabold text-emerald-900">
                        {openEventCount}
                      </dd>
                    </div>
                  </dl>

                  {form.registrationRules.trim() && (
                    <div className="flex items-start gap-2 rounded-lg border border-ink/15 bg-sand/60 p-3 text-[11px] text-zinc-700">
                      <ShieldCheck
                        size={13}
                        className="mt-0.5 shrink-0 text-accent"
                        aria-hidden="true"
                      />
                      <p className="whitespace-pre-line leading-relaxed">
                        {form.registrationRules}
                      </p>
                    </div>
                  )}

                  <div className="space-y-2 rounded-lg border-2 border-ink bg-canvas p-3.5 text-xs">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Organizer Desk
                    </p>
                    <div>
                      <p className="font-display text-sm font-bold text-ink">
                        {form.contactName.trim() ||
                          `${form.shortName.trim() || club.slug.toUpperCase()} Coordinator`}
                      </p>
                      <p className="text-[11px] text-zinc-600">
                        {form.contactRole.trim() || "Chapter Representative"}
                      </p>
                    </div>
                    {form.contactPhone.trim() && (
                      <p className="inline-flex items-center gap-1.5 text-[11px] text-zinc-700">
                        <Phone size={11} aria-hidden="true" />
                        <span>{form.contactPhone}</span>
                      </p>
                    )}
                    {form.contactEmail.trim() && (
                      <p className="flex items-center gap-1.5 text-[11px] text-zinc-700">
                        <Mail size={11} className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{form.contactEmail}</span>
                      </p>
                    )}
                    {hasPreviewSocials && (
                      <div className="flex flex-wrap gap-1.5 border-t border-ink/10 pt-2">
                        {previewWebsite && (
                          <span className="inline-flex items-center gap-1 rounded border border-ink/20 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold">
                            <Globe size={10} aria-hidden="true" />
                            Website
                          </span>
                        )}
                        {previewInstagram && (
                          <span className="rounded border border-ink/20 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold">
                            Instagram
                          </span>
                        )}
                        {previewLinkedin && (
                          <span className="rounded border border-ink/20 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold">
                            LinkedIn
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              </div>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
