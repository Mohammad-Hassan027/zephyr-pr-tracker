"use client";

import { useEffect } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import { AlertTriangle } from "@/lib/icons";

export default function EventDetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Event detail page error:", error);
  }, [error]);

  return (
    <>
      <Header />
      <main className="page-shell flex min-h-[70vh] items-center justify-center">
        <div className="surface-card w-full max-w-md p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600">
            <AlertTriangle size={24} aria-hidden="true" />
          </div>
          <h1 className="page-title text-xl sm:text-2xl">
            Could not load event
          </h1>
          <p className="page-subtitle text-sm text-zinc-500">
            {error?.message ||
              "An unexpected error occurred while loading this event."}
          </p>
          <div className="flex flex-col justify-center gap-2 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={() => reset()}
              className="btn-primary"
            >
              Try Again
            </button>
            <Link href="/events" className="btn-secondary">
              Back to Events
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
