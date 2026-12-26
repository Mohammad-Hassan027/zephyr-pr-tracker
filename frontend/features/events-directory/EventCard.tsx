import Link from "next/link";
import { Award, Banknote, Calendar, MapPin } from "@/lib/icons";
import type { DiscoveryEvent } from "@/lib/events-directory";
import { EventMeta } from "@/components/events/EventMeta";
import { EventStatusBadge } from "@/components/events/EventStatusBadge";
import { RegistrationCTA } from "@/components/events/RegistrationCTA";

interface EventCardProps {
  event: DiscoveryEvent;
  previewMode?: boolean;
  previewFields?: {
    eventType?: boolean;
    category?: boolean;
    format?: boolean;
    date?: boolean;
    fee?: boolean;
  };
}

export function EventCard({
  event,
  previewMode = false,
  previewFields,
}: EventCardProps) {
  const dateDisplay = event.formattedDate
    ? event.formattedTime
      ? `${event.formattedDate} · ${event.formattedTime}`
      : event.formattedDate
    : previewMode
      ? ""
      : "Date to be announced";

  const feeText = event.isFree ? "Free entry" : `${event.feeLabel} entry`;
  const displayName = event.name || (previewMode ? "Untitled event" : "");
  const showDateRow = !previewMode || Boolean(previewFields?.date);
  const showFeeRow = !previewMode || Boolean(previewFields?.fee);
  const showDetailsStrip =
    showDateRow ||
    Boolean(event.venue) ||
    showFeeRow ||
    Boolean(event.prizeLabel);

  return (
    <article className="surface-card flex min-w-0 flex-col justify-between gap-4 p-5 transition hover:border-zinc-300 hover:shadow-elevated sm:p-6">
      <div className="space-y-3">
        {/* Top Row: Title + Organizer + Availability */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h3 className="break-words font-sans text-lg font-bold tracking-tight text-zinc-900">
              {previewMode ? (
                <span>{displayName}</span>
              ) : (
                <Link
                  href={event.detailHref}
                  className="rounded transition hover:text-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  {displayName}
                </Link>
              )}
            </h3>

            {event.clubName && (
              <p className="text-xs text-zinc-500">
                Hosted by{" "}
                {event.clubHref && !previewMode ? (
                  <Link
                    href={event.clubHref}
                    className="font-medium text-zinc-700 underline decoration-zinc-300 underline-offset-2 transition hover:text-brand-700 hover:decoration-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  >
                    {event.clubName}
                  </Link>
                ) : (
                  <span className="font-medium text-zinc-700">
                    {event.clubName}
                  </span>
                )}
              </p>
            )}
          </div>

          {(!previewMode || previewFields?.date) && (
            <div className="shrink-0 self-start">
              <EventStatusBadge availability={event.availability} size="sm" />
            </div>
          )}
        </div>

        {/* Category, Type, Format Metadata */}
        <EventMeta
          eventType={
            previewMode && !previewFields?.eventType ? null : event.eventType
          }
          category={
            previewMode && !previewFields?.category ? null : event.category
          }
          format={previewMode && !previewFields?.format ? null : event.format}
          isFree={event.isFree}
          showFreeBadge={event.isFree && (!previewMode || previewFields?.fee)}
        />

        {/* Short Description */}
        {event.hasDescription && event.description && (
          <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600 sm:text-sm">
            {event.description}
          </p>
        )}

        {/* Schedule, Location, Pricing & Reward */}
        {showDetailsStrip && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-zinc-200/70 bg-zinc-50/70 px-3.5 py-2.5 text-xs text-zinc-700">
            {showDateRow && (
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Calendar
                  size={13}
                  className="shrink-0 text-zinc-400"
                  aria-hidden="true"
                />
                <time
                  dateTime={event.isoDate || undefined}
                  suppressHydrationWarning
                >
                  {dateDisplay}
                </time>
              </span>
            )}

            {event.venue && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <MapPin
                  size={13}
                  className="shrink-0 text-zinc-400"
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">{event.venue}</span>
              </span>
            )}

            {showFeeRow && (
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-zinc-900">
                <Banknote
                  size={13}
                  className="shrink-0 text-zinc-400"
                  aria-hidden="true"
                />
                <span>{feeText}</span>
              </span>
            )}

            {event.prizeLabel && (
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-brand-700">
                <Award
                  size={13}
                  className="shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                <span>Prize: {event.prizeLabel}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
        {previewMode ? (
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="btn-secondary w-full cursor-not-allowed px-4 py-2 text-xs font-medium opacity-60 sm:w-auto"
          >
            View details
          </button>
        ) : (
          <Link
            href={event.detailHref}
            className="btn-secondary w-full px-4 py-2 text-xs font-medium sm:w-auto"
          >
            View details
          </Link>
        )}

        <RegistrationCTA
          canRegister={previewMode ? false : event.canRegister}
          canJoinWaitlist={previewMode ? false : event.canJoinWaitlist}
          ctaLabel={previewMode ? "Preview only" : event.ctaLabel}
          registerHref={event.registerHref}
          eventName={event.name}
          size="sm"
          className="w-full sm:w-auto"
        />
      </div>
    </article>
  );
}
