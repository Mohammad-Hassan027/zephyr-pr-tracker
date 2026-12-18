import Link from "next/link";
import { AlertTriangle, RefreshCw } from "@/lib/icons";

interface EventErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

export function EventErrorState({ message, onRetry }: EventErrorStateProps) {
  return (
    <div
      role="alert"
      className="surface-card space-y-4 p-8 text-center sm:p-10"
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600">
        <AlertTriangle size={22} aria-hidden="true" />
      </div>

      <div className="space-y-1">
        <h2 className="text-base font-semibold text-zinc-900">
          Unable to load events
        </h2>
        <p className="mx-auto max-w-md text-xs leading-relaxed text-zinc-500 sm:text-sm">
          {message ||
            "We could not retrieve the latest event listings right now. Please check your connection and try again."}
        </p>
      </div>

      <div className="flex flex-col justify-center gap-2 pt-1 sm:flex-row">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="btn-primary px-4 py-2 text-xs"
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Retry</span>
          </button>
        )}
        <Link href="/clubs" className="btn-secondary px-4 py-2 text-xs">
          Browse Clubs Directory
        </Link>
      </div>
    </div>
  );
}
