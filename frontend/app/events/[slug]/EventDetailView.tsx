"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  MapPin,
  Users,
  XCircle,
} from "@/lib/icons";
import type { EventItem, EventRegistrationStatus } from "@/lib/api/types";
import { getEventDetailState } from "@/lib/event-detail-state";

function formatDisplayDate(isoDate: string | null) {
  if (!isoDate) return "Date to be announced";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Date to be announced";
  return parsed.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatDisplayTime(isoDate: string | null) {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusBadgeMeta(status: EventRegistrationStatus) {
  switch (status) {
    case "open":
      return {
        badgeClass: "badge-approved",
        Icon: CheckCircle2,
      };
    case "full":
      return {
        badgeClass: "badge-pending",
        Icon: Clock,
      };
    case "draft":
      return {
        badgeClass: "pill-chip",
        Icon: Clock,
      };
    case "closed":
    case "completed":
    case "expired":
    default:
      return {
        badgeClass: "badge-rejected",
        Icon: XCircle,
      };
  }
}

export default function EventDetailView({
  initialEvent,
  clubSlugQuery = "",
  referralCode = "",
}: {
  initialEvent: EventItem;
  clubSlugQuery?: string;
  referralCode?: string;
}) {
  const [copied, setCopied] = useState(false);

  const { data: event = initialEvent } = useQuery<EventItem>({
    queryKey: ["public-event-detail", initialEvent.slug, clubSlugQuery],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (clubSlugQuery) params.set("club", clubSlugQuery);
      const query = params.toString();
      const url = query
        ? `/api/events/${encodeURIComponent(initialEvent.slug)}?${query}`
        : `/api/events/${encodeURIComponent(initialEvent.slug)}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return initialEvent;
      return (await res.json()) as EventItem;
    },
    initialData: initialEvent,
    initialDataUpdatedAt: 0,
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });

  const detail = getEventDetailState({
    event,
    referralCode,
    clubSlugFallback: clubSlugQuery,
  });

  const statusMeta = getStatusBadgeMeta(detail.registrationStatus);
  const StatusBadgeIcon = statusMeta.Icon;
  const formattedDate = formatDisplayDate(detail.isoDate);
  const formattedTime = formatDisplayTime(detail.isoDate);

  function handleCopyLink() {
    if (typeof window === "undefined") return;
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <main className="page-shell space-y-6">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/clubs"
          className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-zinc-500 transition hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        >
          <ChevronLeft size={14} aria-hidden="true" />
          <span>Back to Clubs Directory</span>
        </Link>

        {detail.clubSlug && (
          <Link
            href={`/register/${encodeURIComponent(detail.clubSlug)}`}
            className="inline-flex min-h-9 items-center gap-1.5 font-mono text-xs text-zinc-500 transition hover:text-zinc-900"
          >
            <span>All {detail.clubName || detail.clubSlug} events</span>
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Hero Header Card */}
      <section className="surface-card p-5 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {detail.clubName && (
                <span className="pill-chip">{detail.clubName}</span>
              )}
              <span className={statusMeta.badgeClass}>
                <StatusBadgeIcon size={12} aria-hidden="true" />
                <span>{detail.registrationStatusLabel}</span>
              </span>
              <span className="font-mono text-[11px] text-zinc-400">
                /{detail.slug}
              </span>
            </div>

            <h1 className="page-title">{detail.name}</h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-600 font-mono">
              <span className="inline-flex items-center gap-1.5">
                <Calendar size={14} className="shrink-0 text-zinc-400" aria-hidden="true" />
                <time dateTime={detail.isoDate || undefined} suppressHydrationWarning>
                  {formattedDate}
                  {formattedTime ? ` · ${formattedTime}` : ""}
                </time>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={14} className="shrink-0 text-zinc-400" aria-hidden="true" />
                <span className="break-words">{detail.venueLabel}</span>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyLink}
              className="btn-secondary px-3.5 py-2.5 text-xs"
            >
              {copied ? (
                <>
                  <Check size={14} className="text-emerald-600" aria-hidden="true" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy size={14} aria-hidden="true" />
                  <span>Share Event</span>
                </>
              )}
            </button>

            {detail.canRegister || detail.canJoinWaitlist ? (
              <Link
                href={detail.registerHref}
                className="btn-primary px-5 py-2.5 text-xs font-semibold"
              >
                <span>{detail.ctaLabel}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="btn-primary px-5 py-2.5 text-xs font-semibold"
              >
                {detail.ctaLabel}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Content + Sidebar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Key Details & Description */}
        <div className="space-y-6 lg:col-span-2">
          {/* Structured Logistics Cards */}
          <section className="surface-card p-5 sm:p-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-4">
              Event Details
            </h2>

            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-1">
                <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Calendar size={13} aria-hidden="true" />
                  <span>Date &amp; Time</span>
                </dt>
                <dd className="text-sm font-semibold text-zinc-900">
                  <time dateTime={detail.isoDate || undefined} suppressHydrationWarning>
                    {formattedDate}
                  </time>
                </dd>
                {formattedTime && (
                  <dd className="font-mono text-xs text-zinc-500" suppressHydrationWarning>
                    {formattedTime}
                  </dd>
                )}
              </div>

              <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-1">
                <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <MapPin size={13} aria-hidden="true" />
                  <span>Venue</span>
                </dt>
                <dd className="break-words text-sm font-semibold text-zinc-900">
                  {detail.venueLabel}
                </dd>
                {detail.clubName && (
                  <dd className="text-xs text-zinc-500">
                    Hosted by {detail.clubName}
                  </dd>
                )}
              </div>

              <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-1">
                <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Banknote size={13} aria-hidden="true" />
                  <span>Entry Fee</span>
                </dt>
                <dd className="font-mono text-lg font-bold text-zinc-900">
                  {detail.feeLabel}
                </dd>
                <dd className="text-xs text-zinc-500">
                  {detail.isFree
                    ? "Free entry · registration still required"
                    : "Per participant · verified via UPI proof"}
                </dd>
              </div>

              <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-2">
                <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Users size={13} aria-hidden="true" />
                  <span>Capacity</span>
                </dt>
                <dd className="text-sm font-semibold text-zinc-900">
                  {detail.capacityLabel}
                </dd>
                {detail.hasCapacityLimit && detail.capacity !== null ? (
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className={`h-full rounded-full transition-all ${
                          detail.remainingSpots === 0
                            ? "bg-rose-500"
                            : detail.capacityPercentage >= 80
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                        }`}
                        style={{ width: `${detail.capacityPercentage}%` }}
                      />
                    </div>
                    <p className="font-mono text-[11px] text-zinc-500">
                      {detail.approvedCount} / {detail.capacity} approved
                      {detail.waitlistedCount > 0 ? ` · ${detail.waitlistedCount} waitlisted` : ""}
                    </p>
                  </div>
                ) : (
                  <p className="font-mono text-[11px] text-zinc-500">
                    {detail.approvedCount > 0
                      ? `${detail.approvedCount} approved · no seat cap`
                      : "Open capacity"}
                  </p>
                )}
              </div>
            </dl>
          </section>

          {/* Description Card */}
          <section className="surface-card p-5 sm:p-6 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Event Description
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
              {detail.descriptionText}
            </p>
          </section>
        </div>

        {/* Right Sidebar: Registration Status & CTA */}
        <aside className="space-y-4">
          <section className="surface-card p-5 sm:p-6 space-y-5 lg:sticky lg:top-20">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Registration Status
                </span>
                <span className={statusMeta.badgeClass}>
                  <StatusBadgeIcon size={12} aria-hidden="true" />
                  <span>{detail.registrationStatusLabel}</span>
                </span>
              </div>
              <p className="text-xs leading-relaxed text-zinc-600">
                {detail.registrationStatusDescription}
              </p>
            </div>

            <div className="space-y-2.5 border-y border-zinc-100 py-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500">Entry Fee</span>
                <span className="font-mono font-semibold text-zinc-900">
                  {detail.feeLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500">Availability</span>
                <span className="font-mono font-semibold text-zinc-900">
                  {detail.hasCapacityLimit && detail.capacity !== null
                    ? `${detail.remainingSpots} / ${detail.capacity} left`
                    : "Unlimited"}
                </span>
              </div>
              {detail.waitlistedCount > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Waitlist Queue</span>
                  <span className="font-mono font-semibold text-purple-700">
                    {detail.waitlistedCount} waiting
                  </span>
                </div>
              )}
              {detail.clubName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Organizer</span>
                  <span className="font-medium text-zinc-900 text-right">
                    {detail.clubName}
                  </span>
                </div>
              )}
            </div>

            {detail.preservedReferralCode && (
              <div className="rounded-lg border border-brand-200/80 bg-brand-50/70 px-3 py-2 text-xs text-brand-800">
                Referral code applied:{" "}
                <span className="font-mono font-semibold">
                  {detail.preservedReferralCode}
                </span>
              </div>
            )}

            <div className="space-y-2.5">
              {detail.canRegister || detail.canJoinWaitlist ? (
                <Link
                  href={detail.registerHref}
                  className="btn-primary w-full py-3 text-sm font-semibold"
                >
                  <span>{detail.ctaLabel}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="btn-primary w-full py-3 text-sm font-semibold"
                >
                  {detail.ctaLabel}
                </button>
              )}

              <Link
                href="/clubs"
                className="btn-secondary w-full py-2.5 text-xs font-medium"
              >
                Browse All Events
              </Link>
            </div>

            <div className="border-t border-zinc-100 pt-3 text-center text-xs text-zinc-500">
              Already registered?{" "}
              <Link
                href="/my-status"
                className="font-medium text-brand-600 hover:underline"
              >
                Check your ticket status →
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
