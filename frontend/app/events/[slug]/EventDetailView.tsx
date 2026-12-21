"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Award,
  Banknote,
  Calendar,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  Info,
  Mail,
  MapPin,
  ShieldCheck,
  Users,
} from "@/lib/icons";
import type { EventItem } from "@/lib/api/types";
import { getEventDetailState } from "@/lib/event-detail-state";
import { toDiscoveryEvent } from "@/lib/events-directory";
import { EventMeta } from "@/components/events/EventMeta";
import { EventStatusBadge } from "@/components/events/EventStatusBadge";
import { RegistrationCTA } from "@/components/events/RegistrationCTA";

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

function formatDeadlineDate(isoDate: string | null) {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function EventDetailView({
  initialEvent,
  clubSlugQuery = "",
  referralCode = "",
  relatedEvents = [],
}: {
  initialEvent: EventItem;
  clubSlugQuery?: string;
  referralCode?: string;
  relatedEvents?: EventItem[];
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
  const discovery = toDiscoveryEvent({
    ...event,
    club:
      event.club && typeof event.club === "object"
        ? event.club
        : detail.clubSlug
          ? { name: detail.clubName || detail.clubSlug, slug: detail.clubSlug }
          : undefined,
  });

  const formattedDate = formatDisplayDate(detail.isoDate);
  const formattedTime = discovery.formattedTime;
  const deadlineLabel = formatDeadlineDate(detail.registrationDeadlineIso);
  const opensAtLabel = formatDeadlineDate(detail.registrationOpensAtIso);
  const clubProfileHref = detail.clubSlug
    ? `/clubs/${encodeURIComponent(detail.clubSlug)}`
    : "/clubs";
  const clubRegisterHref = detail.clubSlug
    ? `/register/${encodeURIComponent(detail.clubSlug)}`
    : "/register";

  function handleCopyLink() {
    if (typeof window === "undefined") return;
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const hasParticipationFacts = Boolean(
    detail.teamSizeLabel ||
      opensAtLabel ||
      deadlineLabel ||
      detail.prizeLabel ||
      detail.perksText,
  );

  return (
    <>
      <main id="main-content" className="page-shell space-y-6 pb-28 md:pb-10">
        {/* Top Breadcrumb Bar */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center justify-between gap-2">
          <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-zinc-600">
            <li>
              <Link href="/" className="hover:text-ink hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/events" className="hover:text-ink hover:underline">
                Events
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-semibold text-ink truncate max-w-[16rem] sm:max-w-sm">
              {detail.name}
            </li>
          </ol>

          {detail.clubSlug && (
            <div className="flex items-center gap-3">
              <Link
                href="/events"
                className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-zinc-600 transition hover:text-ink"
              >
                <ChevronLeft size={14} aria-hidden="true" />
                <span>Back to Events</span>
              </Link>
              <Link
                href={clubProfileHref}
                className="inline-flex min-h-9 items-center gap-1.5 font-mono text-xs text-zinc-600 transition hover:text-ink rounded focus:outline-none focus:ring-2 focus:ring-accent/30"
              >
                <span>All {detail.clubName || detail.clubSlug} events</span>
                <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </div>
          )}
        </nav>

        {/* Optional Hero Banner */}
        {discovery.bannerUrl && (
          <div className="brutal-card overflow-hidden bg-card">
            <img
              src={discovery.bannerUrl}
              alt={discovery.bannerAlt || `${detail.name} banner`}
              className="max-h-72 w-full object-cover"
            />
          </div>
        )}

        {/* Top Event Overview Card (All key decision info + primary CTA above the fold) */}
        <section className="surface-card p-5 sm:p-8 space-y-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <EventStatusBadge
                  availability={discovery.availability}
                  size="md"
                />
                <EventMeta
                  eventType={discovery.eventType}
                  category={discovery.category}
                  format={discovery.format}
                  isFree={detail.isFree}
                  showFreeBadge={detail.isFree}
                />
              </div>

              <div className="space-y-1.5">
                <h1 className="page-title">{detail.name}</h1>
                {detail.clubName && (
                  <p className="text-sm text-zinc-600">
                    Hosted by{" "}
                    <Link
                      href={clubProfileHref}
                      className="font-semibold text-zinc-900 underline decoration-zinc-300 underline-offset-2 transition hover:text-brand-700 hover:decoration-brand-400"
                    >
                      {detail.clubName}
                    </Link>
                  </p>
                )}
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
                    <Check
                      size={14}
                      className="text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy size={14} aria-hidden="true" />
                    <span>Share Event</span>
                  </>
                )}
              </button>

              <RegistrationCTA
                canRegister={detail.canRegister}
                canJoinWaitlist={detail.canJoinWaitlist}
                ctaLabel={detail.ctaLabel}
                registerHref={detail.registerHref}
                eventName={detail.name}
                size="md"
              />
            </div>
          </div>

          {/* Top Decision-Making Key Strip */}
          <dl className="grid grid-cols-1 gap-3 border-t border-zinc-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3.5 space-y-1">
              <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <Calendar size={13} aria-hidden="true" />
                <span>Date{formattedTime ? " & Time" : ""}</span>
              </dt>
              <dd className="text-sm font-semibold text-zinc-900">
                <time dateTime={detail.isoDate || undefined} suppressHydrationWarning>
                  {formattedDate}
                </time>
              </dd>
              {formattedTime && (
                <dd
                  className="font-mono text-xs text-zinc-600"
                  suppressHydrationWarning
                >
                  {formattedTime}
                </dd>
              )}
            </div>

            <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3.5 space-y-1">
              <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <MapPin size={13} aria-hidden="true" />
                <span>Location</span>
              </dt>
              <dd className="break-words text-sm font-semibold text-zinc-900">
                {detail.venueLabel}
              </dd>
              {discovery.format && (
                <dd className="font-mono text-xs text-zinc-500">
                  {discovery.format} event
                </dd>
              )}
            </div>

            <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3.5 space-y-1">
              <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <Banknote size={13} aria-hidden="true" />
                <span>Entry Fee</span>
              </dt>
              <dd className="font-mono text-base font-bold text-zinc-900">
                {detail.feeLabel}
              </dd>
              <dd className="text-xs text-zinc-500">
                {detail.isFree
                  ? "Free entry · registration required"
                  : "Per participant"}
              </dd>
            </div>

            <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3.5 space-y-1.5">
              <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <Users size={13} aria-hidden="true" />
                <span>Availability</span>
              </dt>
              <dd className="text-sm font-semibold text-zinc-900">
                {detail.capacityLabel}
              </dd>
              {detail.hasCapacityLimit && detail.capacity !== null ? (
                <div className="space-y-1">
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
                    {detail.approvedCount} / {detail.capacity} filled
                    {detail.waitlistedCount > 0
                      ? ` · ${detail.waitlistedCount} waitlisted`
                      : ""}
                  </p>
                </div>
              ) : (
                <p className="font-mono text-[11px] text-zinc-500">
                  {detail.approvedCount > 0
                    ? `${detail.approvedCount} registered`
                    : "Open capacity"}
                </p>
              )}
            </div>
          </dl>
        </section>

        {/* Main Content + Registration Sidebar */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left 2 Columns: Rich Event Information */}
          <div className="space-y-6 lg:col-span-2">
            {/* About this event */}
            <section
              aria-label="Event Description"
              className="surface-card space-y-3 p-5 sm:p-6"
            >
              <div className="flex items-center gap-2">
                <Info size={14} className="text-zinc-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-zinc-900">
                  About this event
                </h2>
                <span className="sr-only">Event Description</span>
              </div>
              <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                {detail.descriptionText}
              </p>
            </section>

            {/* What participants can expect */}
            {detail.expectationsText && (
              <section className="surface-card space-y-3 p-5 sm:p-6">
                <h2 className="text-sm font-semibold text-zinc-900">
                  What participants can expect
                </h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                  {detail.expectationsText}
                </p>
              </section>
            )}

            {/* Rules and eligibility */}
            {(detail.rulesText ||
              discovery.eligibilityText ||
              discovery.requiredMaterialsText ||
              discovery.rulesUrl) && (
              <section className="surface-card space-y-4 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    size={14}
                    className="text-zinc-500"
                    aria-hidden="true"
                  />
                  <h2 className="text-sm font-semibold text-zinc-900">
                    Rules, Eligibility &amp; Materials
                  </h2>
                </div>
                {detail.rulesText && (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                    {detail.rulesText}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {discovery.eligibilityText && (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 text-xs">
                      <span className="block font-mono text-[10px] font-bold uppercase text-zinc-500">
                        Eligibility
                      </span>
                      <span className="mt-1 block text-zinc-800">
                        {discovery.eligibilityText}
                      </span>
                    </div>
                  )}
                  {discovery.requiredMaterialsText && (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 text-xs">
                      <span className="block font-mono text-[10px] font-bold uppercase text-zinc-500">
                        Required Materials
                      </span>
                      <span className="mt-1 block text-zinc-800">
                        {discovery.requiredMaterialsText}
                      </span>
                    </div>
                  )}
                </div>
                {discovery.rulesUrl && (
                  <a
                    href={discovery.rulesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary inline-flex px-3.5 py-2 text-xs"
                  >
                    Open Official Rulebook PDF →
                  </a>
                )}
              </section>
            )}

            {/* Participation Details (Team size, Deadline, Prizes, Perks — shown only when data exists) */}
            {hasParticipationFacts && (
              <section className="surface-card space-y-4 p-5 sm:p-6">
                <h2 className="text-sm font-semibold text-zinc-900">
                  Participation &amp; Rewards
                </h2>
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {detail.teamSizeLabel && (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-1">
                      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        <Users size={13} aria-hidden="true" />
                        <span>Team size</span>
                      </dt>
                      <dd className="text-sm font-semibold text-zinc-900">
                        {detail.teamSizeLabel}
                      </dd>
                    </div>
                  )}

                  {opensAtLabel && (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-1">
                      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        <Clock size={13} aria-hidden="true" />
                        <span>Registration opens</span>
                      </dt>
                      <dd className="text-sm font-semibold text-zinc-900">
                        {opensAtLabel}
                      </dd>
                    </div>
                  )}

                  {deadlineLabel && (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-1">
                      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        <Clock size={13} aria-hidden="true" />
                        <span>Registration deadline</span>
                      </dt>
                      <dd className="text-sm font-semibold text-zinc-900">
                        {deadlineLabel}
                      </dd>
                    </div>
                  )}

                  {detail.prizeLabel && (
                    <div className="rounded-lg border border-brand-200/80 bg-brand-50/40 p-4 space-y-1">
                      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                        <Award size={13} aria-hidden="true" />
                        <span>Prizes or rewards</span>
                      </dt>
                      <dd className="text-sm font-bold text-zinc-900">
                        {detail.prizeLabel}
                      </dd>
                    </div>
                  )}

                  {detail.perksText && (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 space-y-1">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        What participants receive
                      </dt>
                      <dd className="whitespace-pre-line text-sm text-zinc-800">
                        {detail.perksText}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
            )}

            {/* Contact information (shown when data exists) */}
            {detail.contactInfoText && (
              <section className="surface-card space-y-2 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <Mail size={14} className="text-zinc-400" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-zinc-900">
                    Contact information
                  </h2>
                </div>
                <p className="whitespace-pre-line text-sm text-zinc-700">
                  {detail.contactInfoText}
                </p>
              </section>
            )}

            {/* Hosted by / Club profile section */}
            {(detail.clubName || detail.clubSlug) && (
              <section className="surface-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="space-y-1">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Hosted by
                  </p>
                  <h2 className="text-base font-bold text-zinc-900">
                    {detail.clubName || detail.clubSlug}
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Explore more events and register directly with this organizing club.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={clubProfileHref}
                    className="btn-secondary px-3.5 py-2 text-xs"
                  >
                    Club profile
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                  <Link
                    href={clubRegisterHref}
                    className="btn-primary px-3.5 py-2 text-xs"
                  >
                    Register form
                  </Link>
                </div>
              </section>
            )}

            {/* Related Events */}
            {relatedEvents.length > 0 && (
              <section className="surface-card space-y-4 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-zinc-900">
                    Related Chapter &amp; Category Events
                  </h2>
                  <Link
                    href="/events"
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    All events →
                  </Link>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {relatedEvents.map((rel) => {
                    const relDisc = toDiscoveryEvent(rel);
                    return (
                      <Link
                        key={rel.slug}
                        href={relDisc.detailHref}
                        className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 text-xs transition hover:border-zinc-400 hover:bg-white"
                      >
                        <p className="font-mono text-[10px] uppercase text-zinc-500">
                          {relDisc.clubName || relDisc.category}
                        </p>
                        <p className="mt-1 font-semibold text-zinc-900 line-clamp-2">
                          {relDisc.name}
                        </p>
                        <p className="mt-2 font-mono text-[11px] font-semibold text-brand-700">
                          {relDisc.feeLabel} · {relDisc.availability.label}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          {/* Right Sidebar: Registration Status & CTA */}
          <aside className="space-y-4">
            <section className="surface-card space-y-5 p-5 sm:p-6 lg:sticky lg:top-20">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Registration Status
                  </span>
                  <EventStatusBadge
                    availability={discovery.availability}
                    size="sm"
                  />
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
                      : "Open"}
                  </span>
                </div>
                {detail.prizeLabel && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Prize</span>
                    <span className="font-mono font-semibold text-brand-700">
                      {detail.prizeLabel}
                    </span>
                  </div>
                )}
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
                    <Link
                      href={clubProfileHref}
                      className="text-right font-medium text-zinc-900 hover:text-brand-700 hover:underline"
                    >
                      {detail.clubName}
                    </Link>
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
                <RegistrationCTA
                  canRegister={detail.canRegister}
                  canJoinWaitlist={detail.canJoinWaitlist}
                  ctaLabel={detail.ctaLabel}
                  registerHref={detail.registerHref}
                  eventName={detail.name}
                  fullWidth
                  size="lg"
                />

                <Link
                  href="/events"
                  className="btn-secondary w-full py-2.5 text-xs font-medium"
                >
                  Browse All Events
                </Link>
              </div>

              <div className="border-t border-zinc-100 pt-3 text-center text-xs text-zinc-500">
                Already registered?{" "}
                <Link
                  href="/my-registrations"
                  className="font-medium text-brand-600 hover:underline"
                >
                  Check your ticket status →
                </Link>
              </div>
            </section>
          </aside>
        </div>
      </main>

      {/* Mobile Sticky Bottom Action Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 px-3 py-2.5 shadow-elevated backdrop-blur-md md:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-sm font-bold text-zinc-900">
              {detail.feeLabel}
            </p>
            <p className="truncate font-mono text-[11px] text-zinc-500">
              {discovery.availability.label}
            </p>
          </div>
          <RegistrationCTA
            canRegister={detail.canRegister}
            canJoinWaitlist={detail.canJoinWaitlist}
            ctaLabel={detail.ctaLabel}
            registerHref={detail.registerHref}
            eventName={detail.name}
            size="md"
            className="shrink-0 px-5"
          />
        </div>
      </div>
    </>
  );
}
