import Link from "next/link";
import Header from "@/components/Header";
import { FileQuestion } from "@/lib/icons";

export default function ClubProfileNotFound() {
  return (
    <>
      <Header />
      <main className="page-shell flex min-h-[70vh] items-center justify-center">
        <div className="brutal-card w-full max-w-md space-y-4 bg-card p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border-2 border-ink bg-sand text-ink">
            <FileQuestion size={24} aria-hidden="true" />
          </div>
          <span className="pill-chip">404 · Chapter Unavailable</span>
          <h1 className="page-title text-xl sm:text-2xl">Chapter Not Found</h1>
          <p className="page-subtitle text-sm text-zinc-600">
            This club or chapter profile does not exist, is unpublished, or is awaiting approval.
          </p>
          <div className="flex flex-col justify-center gap-2 pt-2 sm:flex-row">
            <Link href="/clubs" className="btn-primary px-4 py-2 text-xs">
              Browse Chapters
            </Link>
            <Link href="/events" className="btn-secondary px-4 py-2 text-xs">
              Explore Events
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
