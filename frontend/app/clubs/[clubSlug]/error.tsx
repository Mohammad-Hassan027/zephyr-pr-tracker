"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw } from "@/lib/icons";

export default function ClubProfileError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="page-shell flex min-h-[65vh] items-center justify-center">
      <div className="brutal-card w-full max-w-md space-y-4 bg-card p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border-2 border-ink bg-rose-50 text-rose-700">
          <AlertTriangle size={22} aria-hidden="true" />
        </div>
        <span className="pill-chip">Unexpected Error</span>
        <h1 className="font-display text-xl font-extrabold text-ink">
          Could Not Load Chapter Profile
        </h1>
        <p className="text-xs text-zinc-600">
          Something went wrong while loading this chapter profile. Please retry or return to the chapters directory.
        </p>
        <div className="flex flex-col justify-center gap-2 pt-2 sm:flex-row">
          <button type="button" onClick={reset} className="btn-primary px-4 py-2 text-xs">
            <RefreshCw size={13} aria-hidden="true" />
            <span>Try Again</span>
          </button>
          <Link href="/clubs" className="btn-secondary px-4 py-2 text-xs">
            Browse Chapters
          </Link>
        </div>
      </div>
    </main>
  );
}
