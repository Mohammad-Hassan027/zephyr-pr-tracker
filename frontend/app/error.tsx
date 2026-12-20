"use client";

import { useEffect } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { AlertTriangle } from "@/lib/icons";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application error:", error);
  }, [error]);

  return (
    <>
      <Header />
      <main id="main-content" className="page-shell flex min-h-[70vh] items-center justify-center">
        <div className="brutal-card w-full max-w-md bg-card p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border-2 border-ink bg-rose-50 text-rose-700">
            <AlertTriangle size={24} aria-hidden="true" />
          </div>
          <h1 className="page-title text-xl sm:text-2xl">Something went wrong</h1>
          <p className="text-xs text-zinc-600">
            {error?.message || "An unexpected error occurred while loading this page."}
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
            <button
              type="button"
              onClick={() => reset()}
              className="btn-brand text-xs"
            >
              Try Again
            </button>
            <Link href="/" className="btn-secondary text-xs">
              Go to Home
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
