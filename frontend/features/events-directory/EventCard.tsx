import Link from "next/link";
import { ArrowUpRight } from "@/lib/icons";
import type { DiscoveryEvent } from "@/lib/events-directory";
import { normalizeSafeExternalUrl } from "@/lib/club-profile";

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

const CATEGORY_POSTER_STYLES: Record<
  string,
  { bg: string; stripe: string; label: string }
> = {
  Technology: {
    bg: "from-zinc-900 via-zinc-800 to-neutral-900",
    stripe: "bg-accent",
    label: "TECH",
  },
  Gaming: {
    bg: "from-neutral-900 via-stone-800 to-zinc-950",
    stripe: "bg-violet-500",
    label: "GAMING",
  },
  Sports: {
    bg: "from-emerald-950 via-zinc-900 to-neutral-950",
    stripe: "bg-emerald-500",
    label: "SPORTS",
  },
  Creative: {
    bg: "from-amber-950 via-stone-900 to-zinc-950",
    stripe: "bg-amber-400",
    label: "CREATIVE",
  },
  Business: {
    bg: "from-slate-900 via-zinc-900 to-neutral-950",
    stripe: "bg-sky-400",
    label: "BUSINESS",
  },
  Culture: {
    bg: "from-rose-950 via-stone-900 to-zinc-950",
    stripe: "bg-rose-400",
    label: "CULTURE",
  },
  Other: {
    bg: "from-zinc-900 via-neutral-800 to-zinc-950",
    stripe: "bg-sand",
    label: "EVENT",
  },
};

function getShortCategoryLabel(category: string | null | undefined) {
  if (!category) return "EVENT";
  if (category === "Technology") return "TECH";
  return category.toUpperCase();
}

function getStatusOverlayBadge(event: DiscoveryEvent): {
  label: string;
  className: string;
} | null {
  if (event.availability.kind === "sold_out") {
    return {
      label: "SOLD OUT",
      className: "border-ink bg-rose-100 text-rose-800",
    };
  }
  if (event.availability.kind === "waitlist") {
    return {
      label: "WAITLIST",
      className: "border-ink bg-purple-100 text-purple-900",
    };
  }
  if (event.registrationStatus === "opening_soon") {
    return {
      label: "OPENING SOON",
      className: "border-ink bg-amber-100 text-amber-900",
    };
  }
  if (
    event.registrationStatus === "closed" ||
    event.registrationStatus === "completed" ||
    event.registrationStatus === "expired"
  ) {
    return {
      label: event.registrationStatus === "completed" ? "COMPLETED" : "CLOSED",
      className: "border-ink bg-zinc-200 text-ink",
    };
  }
  if (event.availability.kind === "limited" && event.availability.spotsLabel) {
    return {
      label: event.availability.spotsLabel.toUpperCase(),
      className: "border-ink bg-amber-100 text-amber-900",
    };
  }
  return null;
}

function formatPrizeBadge(prizeLabel: string | null | undefined): string {
  const raw = String(prizeLabel || "").trim();
  if (!raw) return "Not listed";
  if (/^₹\s*[\d,]+/.test(raw) || /^\d[\d,]*$/.test(raw)) {
    const formatted = raw.startsWith("₹") ? raw : `₹${raw}`;
    return `Worth ${formatted}`;
  }
  return raw;
}

function getActionLabel(event: DiscoveryEvent, previewMode: boolean) {
  if (previewMode) return "PREVIEW";
  if (event.canRegister) return "REGISTER";
  if (event.canJoinWaitlist) return "WAITLIST";
  return "DETAILS";
}

export function EventCard({
  event,
  previewMode = false,
  previewFields,
}: EventCardProps) {
  const displayName = event.name || (previewMode ? "Untitled event" : "");
  const safeBannerUrl = normalizeSafeExternalUrl(event.bannerUrl);
  const categoryKey =
    event.category && CATEGORY_POSTER_STYLES[event.category]
      ? event.category
      : "Other";
  const posterStyle = CATEGORY_POSTER_STYLES[categoryKey];
  const shortCategory = getShortCategoryLabel(event.category);
  const clubBadgeLabel = (
    event.clubName ||
    event.chapters?.[0] ||
    "ZEPHYR"
  ).toUpperCase();
  const statusOverlay = previewMode ? null : getStatusOverlayBadge(event);
  const showFormat = !previewMode || Boolean(previewFields?.format);
  const showCategory = !previewMode || Boolean(previewFields?.category);
  const showFee = !previewMode || Boolean(previewFields?.fee);
  const feeText = event.isFree ? "FREE" : event.feeLabel;
  const prizeText = formatPrizeBadge(event.prizeLabel);
  const actionLabel = getActionLabel(event, previewMode);
  const actionHref =
    event.canRegister || event.canJoinWaitlist
      ? event.registerHref
      : event.detailHref;
  const isActionClosed =
    !previewMode && !event.canRegister && !event.canJoinWaitlist;

  return (
    <article className="group brutal-card-interactive flex min-w-0 flex-col overflow-hidden bg-card">
      {/* Poster / Banner Media Header */}
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b-2 border-ink bg-ink">
        {previewMode ? (
          safeBannerUrl ? (
            <img
              src={safeBannerUrl}
              alt={event.bannerAlt || `${displayName} banner`}
              className="h-full w-full object-cover"
            />
          ) : (
            <PosterFallback
              clubLabel={clubBadgeLabel}
              categoryLabel={shortCategory}
              eventTitle={displayName}
              bgClass={posterStyle.bg}
              stripeClass={posterStyle.stripe}
            />
          )
        ) : (
          <Link
            href={event.detailHref}
            className="block h-full w-full focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent"
            aria-label={`View details for ${displayName}`}
          >
            {safeBannerUrl ? (
              <img
                src={safeBannerUrl}
                alt={event.bannerAlt || `${displayName} banner`}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <PosterFallback
                clubLabel={clubBadgeLabel}
                categoryLabel={shortCategory}
                eventTitle={displayName}
                bgClass={posterStyle.bg}
                stripeClass={posterStyle.stripe}
              />
            )}
          </Link>
        )}

        {/* Top-left: Chapter + optional status badge */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 flex max-w-[60%] flex-wrap items-center gap-1.5">
          {event.clubHref && !previewMode ? (
            <Link
              href={event.clubHref}
              className="pointer-events-auto truncate rounded-md border border-ink bg-card/95 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink shadow-subtle backdrop-blur-sm transition hover:bg-sand focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {clubBadgeLabel}
            </Link>
          ) : (
            <span className="truncate rounded-md border border-ink bg-card/95 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink shadow-subtle backdrop-blur-sm">
              {clubBadgeLabel}
            </span>
          )}

          {statusOverlay && (
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider shadow-subtle ${statusOverlay.className}`}
            >
              {statusOverlay.label}
            </span>
          )}
        </div>

        {/* Top-right: Format + Category badges */}
        <div className="pointer-events-none absolute right-2.5 top-2.5 flex max-w-[40%] flex-wrap items-center justify-end gap-1.5">
          {showFormat && event.format && (
            <span className="rounded-md border border-ink bg-card/95 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink shadow-subtle backdrop-blur-sm">
              {event.format.toUpperCase()}
            </span>
          )}
          {showCategory && (
            <span className="rounded-md border border-ink bg-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white shadow-subtle">
              {shortCategory}
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0 space-y-2">
          <h3 className="break-words font-display text-lg font-extrabold uppercase leading-tight tracking-tight text-ink sm:text-[19px]">
            {previewMode ? (
              <span>{displayName}</span>
            ) : (
              <Link
                href={event.detailHref}
                className="transition hover:text-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                {displayName}
              </Link>
            )}
          </h3>

          {event.hasDescription && event.description ? (
            <p className="line-clamp-2 text-xs leading-relaxed text-zinc-700">
              {event.description}
            </p>
          ) : (
            <p className="line-clamp-2 text-xs leading-relaxed text-zinc-500">
              {event.formattedDate
                ? `${event.formattedDate}${event.venue ? ` · ${event.venue}` : ""}`
                : event.venue || "Explore schedule, rules, and participation details."}
            </p>
          )}
        </div>

        {/* Footer: Fee + Prize badges (left) and Register CTA arrow (right) */}
        <div className="flex items-center justify-between gap-2 border-t border-ink/15 pt-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {showFee && (
              <span className="rounded-md border border-ink/25 bg-sand/80 px-2.5 py-1 font-mono text-[11px] font-bold leading-none text-ink">
                {feeText}
              </span>
            )}
            <span
              className={`max-w-[10rem] truncate rounded-md border border-ink px-2.5 py-1 font-mono text-[11px] font-semibold leading-none ${
                event.prizeLabel
                  ? "bg-ink text-white"
                  : "bg-zinc-900/90 text-white/90"
              }`}
              title={prizeText}
            >
              {prizeText}
            </span>
          </div>

          {previewMode ? (
            <span className="inline-flex shrink-0 items-center gap-2 opacity-60">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                {actionLabel}
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink bg-ink text-white shadow-brutal-sm">
                <ArrowUpRight size={15} aria-hidden="true" />
              </span>
            </span>
          ) : (
            <Link
              href={actionHref}
              aria-label={`${actionLabel} — ${displayName}`}
              className="group/cta inline-flex shrink-0 items-center gap-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink transition group-hover/cta:text-accent">
                {actionLabel}
              </span>
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink shadow-brutal-sm transition ${
                  isActionClosed
                    ? "bg-zinc-800 text-white group-hover/cta:bg-ink"
                    : "bg-ink text-white group-hover/cta:bg-accent"
                }`}
              >
                <ArrowUpRight size={15} aria-hidden="true" />
              </span>
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function PosterFallback({
  clubLabel,
  categoryLabel,
  eventTitle,
  bgClass,
  stripeClass,
}: {
  clubLabel: string;
  categoryLabel: string;
  eventTitle: string;
  bgClass: string;
  stripeClass: string;
}) {
  return (
    <div
      className={`relative flex h-full w-full flex-col justify-end bg-gradient-to-br p-4 ${bgClass}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 left-0 right-0 h-1.5 ${stripeClass}`}
      />
      <div className="relative space-y-1">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/60">
          {clubLabel} · {categoryLabel}
        </p>
        <p className="line-clamp-2 font-display text-2xl font-extrabold uppercase leading-none tracking-tight text-white/95 sm:text-[26px]">
          {eventTitle}
        </p>
      </div>
    </div>
  );
}
