"use client";

import { useEffect } from "react";
import Header from "@/components/Header";
import { EventErrorState } from "@/features/events-directory/EventErrorState";

export default function EventsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Events directory error:", error);
  }, [error]);

  return (
    <>
      <Header />
      <main className="page-shell flex min-h-[70vh] items-center justify-center">
        <div className="w-full max-w-md">
          <EventErrorState
            message={
              error?.message ||
              "An unexpected error occurred while loading the events directory."
            }
            onRetry={() => reset()}
          />
        </div>
      </main>
    </>
  );
}
