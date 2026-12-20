"use client";

import { Suspense, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import Header from "@/components/Header";
import { useRegistrationStatus } from "@/features/registrations/useRegistrationStatus";
import { RegistrationStatusCard } from "@/features/registrations/RegistrationStatusCard";
import { resolveRegistrationToken } from "@/lib/registration-token";

function StatusPageContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const justSubmitted = searchParams.get("submitted") === "1";

  const { data, error, isLiveConnected } = useRegistrationStatus(params.id);
  const [copied, setCopied] = useState(false);

  const accessToken = resolveRegistrationToken(params.id) || "";

  function getShareUrl() {
    if (typeof window === "undefined") return "";
    const base = `${window.location.origin}/status/${params.id}`;
    return accessToken ? `${base}#token=${accessToken}` : base;
  }

  function handleCopy() {
    if (typeof window !== "undefined") {
      navigator.clipboard?.writeText(getShareUrl()).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  function handleWhatsAppShare() {
    if (typeof window === "undefined" || !data) return;
    const url = getShareUrl();
    const text =
      data.status === "approved"
        ? `I am confirmed for ${data.event?.name}! Reg No: ${data.regNo}. Details: ${url}`
        : `Tracking my registration status for ${data.event?.name}: ${url}`;
    window.open(
      `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`,
      "_blank",
    );
  }

  if (error) {
    return (
      <>
        <Header />
        <main className="mx-auto flex min-h-[75vh] max-w-md items-center justify-center p-4 sm:p-6">
          <div className="surface-card w-full p-8 text-center space-y-3">
            <span className="pill-chip">Status 404</span>
            <h1 className="text-lg font-bold text-zinc-900">
              Registration Not Found
            </h1>
            <p className="text-xs text-zinc-500">{error}</p>
            <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-center">
              <Link href="/my-registrations" className="btn-primary text-xs">
                Look up with email &amp; token →
              </Link>
              <Link href="/clubs" className="btn-secondary text-xs">
                Browse Clubs
              </Link>
            </div>
          </div>
        </main>
      </>
    );
  }

  if (!data) {
    return (
      <>
        <Header />
        <main className="mx-auto flex min-h-[75vh] max-w-md items-center justify-center p-4 sm:p-6">
          <div className="surface-card w-full p-8 text-center space-y-3 animate-pulse">
            <div className="mx-auto h-8 w-8 rounded-full border-2 border-brand-600 border-t-transparent animate-spin" />
            <h1 className="text-sm font-semibold text-zinc-900">
              Loading confirmation &amp; live status...
            </h1>
            <p className="text-xs text-zinc-400 font-mono">
              Connecting to real-time status stream
            </p>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <div className="print:hidden">
        <Header />
      </div>
      <RegistrationStatusCard
        data={data}
        isLiveConnected={isLiveConnected}
        copied={copied}
        accessToken={accessToken}
        justSubmitted={justSubmitted}
        onCopy={handleCopy}
        onWhatsAppShare={handleWhatsAppShare}
      />
    </>
  );
}

export default function StatusPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-md items-center justify-center p-4 sm:p-6">
          <div className="surface-card w-full p-8 text-center space-y-3 animate-pulse">
            <div className="mx-auto h-8 w-8 rounded-full border-2 border-brand-600 border-t-transparent animate-spin" />
            <h1 className="text-sm font-semibold text-zinc-900">
              Loading confirmation...
            </h1>
          </div>
        </main>
      }
    >
      <StatusPageContent />
    </Suspense>
  );
}
