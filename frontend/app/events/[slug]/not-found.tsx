import Link from "next/link";
import Header from "@/components/Header";
import { FileQuestion } from "@/lib/icons";

export default function EventNotFound() {
  return (
    <>
      <Header />
      <main className="page-shell flex min-h-[70vh] items-center justify-center">
        <div className="surface-card w-full max-w-md p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-500">
            <FileQuestion size={24} aria-hidden="true" />
          </div>
          <span className="pill-chip">404 · Event Unavailable</span>
          <h1 className="page-title text-xl sm:text-2xl">Event Not Found</h1>
          <p className="page-subtitle text-sm text-zinc-500">
            This event does not exist, has ended, or is no longer open for public registration.
          </p>
          <div className="flex flex-col justify-center gap-2 pt-2 sm:flex-row">
            <Link href="/events" className="btn-primary">
              Browse Open Events
            </Link>
            <Link href="/my-registrations" className="btn-secondary">
              My Registrations
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
