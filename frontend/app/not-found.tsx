"use client";

import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { FileQuestion } from "@/lib/icons";

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main-content" className="page-shell flex min-h-[70vh] items-center justify-center">
        <div className="brutal-card w-full max-w-md bg-card p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border-2 border-ink bg-sand text-ink">
            <FileQuestion size={24} aria-hidden="true" />
          </div>
          <span className="pill-accent">404 · Route Not Found</span>
          <h1 className="page-title text-xl sm:text-2xl">Page Not Found</h1>
          <p className="text-xs leading-relaxed text-zinc-600 font-mono">
            The Zephyr page you requested does not exist or has been relocated.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
            <Link href="/" className="btn-brand text-xs">
              Zephyr Home
            </Link>
            <Link href="/events" className="btn-primary text-xs">
              Explore Events
            </Link>
            <Link href="/my-registrations" className="btn-secondary text-xs">
              My Registrations
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
