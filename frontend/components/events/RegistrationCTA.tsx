import Link from "next/link";
import { ArrowRight } from "@/lib/icons";

interface RegistrationCTAProps {
  canRegister: boolean;
  canJoinWaitlist: boolean;
  ctaLabel: string;
  registerHref: string;
  eventName?: string;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function RegistrationCTA({
  canRegister,
  canJoinWaitlist,
  ctaLabel,
  registerHref,
  eventName,
  fullWidth = false,
  size = "md",
  className = "",
}: RegistrationCTAProps) {
  const isAvailable = canRegister || canJoinWaitlist;

  const sizeClasses =
    size === "sm"
      ? "px-4 py-2 text-xs font-semibold"
      : size === "lg"
        ? "px-5 py-3 text-sm font-semibold"
        : "px-4 py-2.5 text-xs font-semibold";

  const widthClass = fullWidth ? "w-full" : "";

  if (!isAvailable) {
    return (
      <button
        type="button"
        disabled
        aria-disabled="true"
        aria-label={eventName ? `${ctaLabel} for ${eventName}` : ctaLabel}
        className={`btn-primary ${sizeClasses} ${widthClass} ${className}`.trim()}
      >
        <span>{ctaLabel}</span>
      </button>
    );
  }

  return (
    <Link
      href={registerHref}
      aria-label={eventName ? `${ctaLabel} for ${eventName}` : ctaLabel}
      className={`btn-primary ${sizeClasses} ${widthClass} ${className}`.trim()}
    >
      <span>{ctaLabel}</span>
      <ArrowRight size={size === "lg" ? 15 : 14} aria-hidden="true" />
    </Link>
  );
}
