import { AlertTriangle, CheckCircle2, Clock, XCircle } from "@/lib/icons";
import type { AvailabilityBadgeState } from "@/lib/events-directory";

interface EventStatusBadgeProps {
  availability: AvailabilityBadgeState;
  size?: "sm" | "md";
}

const TONE_CLASSES: Record<AvailabilityBadgeState["tone"], string> = {
  emerald: "border-emerald-200/90 bg-emerald-50 text-emerald-800",
  amber: "border-amber-300/90 bg-amber-50 text-amber-900",
  purple: "border-purple-200/90 bg-purple-50 text-purple-800",
  rose: "border-rose-200/90 bg-rose-50 text-rose-800",
  zinc: "border-zinc-200 bg-zinc-100 text-zinc-700",
};

function getBadgeIcon(kind: AvailabilityBadgeState["kind"]) {
  switch (kind) {
    case "closing_soon":
      return AlertTriangle;
    case "waitlist":
    case "draft":
    case "opening_soon":
      return Clock;
    case "sold_out":
    case "closed":
      return XCircle;
    case "open":
    case "limited":
    default:
      return CheckCircle2;
  }
}

export function EventStatusBadge({
  availability,
  size = "sm",
}: EventStatusBadgeProps) {
  const Icon = getBadgeIcon(availability.kind);
  const toneClass = TONE_CLASSES[availability.tone] || TONE_CLASSES.zinc;
  const sizeClass =
    size === "md"
      ? "px-2.5 py-1 text-xs"
      : "px-2 py-0.5 text-[11px]";

  return (
    <span
      role="status"
      aria-label={availability.srLabel}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-md border font-mono font-semibold tracking-tight ${toneClass} ${sizeClass}`}
    >
      <Icon size={size === "md" ? 13 : 12} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{availability.label}</span>
    </span>
  );
}
