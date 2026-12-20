"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import {
  getRegistrationStatus,
  lookupRegistrations,
  type LookupResult,
  type RegistrationStatus,
} from "@/lib/api/registrations";
import {
  listStoredRegistrationEntries,
  saveRegistrationToken,
} from "@/lib/registration-token";
import { Calendar, Check, Copy, MapPin, Ticket } from "@/lib/icons";
import StatusIcon from "@/components/icons/StatusIcon";

function getPaymentLabel(paymentState?: string, amount?: number) {
  if (!amount || amount <= 0 || paymentState === "not_required") {
    return "Free Entry";
  }
  switch (paymentState) {
    case "paid":
      return `Paid · ₹${amount}`;
    case "failed":
      return `Payment Failed · ₹${amount}`;
    case "refunded":
      return `Refunded · ₹${amount}`;
    case "manual_review":
    case "disputed":
      return `Payment Review · ₹${amount}`;
    default:
      return `Payment Pending · ₹${amount}`;
  }
}

function getNextActionLabel(status: string, paymentState?: string, amount?: number) {
  if (status === "approved") return "View Entry Pass & QR →";
  if (status === "needs_correction") return "Fix & Resubmit →";
  if (status === "pending" && Number(amount || 0) > 0 && paymentState !== "paid") {
    return "Complete Razorpay Checkout →";
  }
  if (status === "waitlisted") return "Check Waitlist Position →";
  return "View Status Timeline →";
}

export function MyRegistrationsView() {
  const [email, setEmail] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [registrations, setRegistrations] = useState<LookupResult[]>([]);
  const [savedRegistrations, setSavedRegistrations] = useState<
    Array<{ id: string; token: string; data: RegistrationStatus }>
  >([]);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadSaved() {
      const entries = listStoredRegistrationEntries();
      if (entries.length === 0) {
        if (active) setLoadingSaved(false);
        return;
      }

      const loaded: Array<{ id: string; token: string; data: RegistrationStatus }> = [];
      await Promise.all(
        entries.slice(0, 12).map(async ({ registrationId, token }) => {
          try {
            const res = await getRegistrationStatus(registrationId, token);
            if (res) {
              loaded.push({ id: registrationId, token, data: res });
            }
          } catch {
            // Skip expired/revoked local tokens silently
          }
        }),
      );

      if (active) {
        loaded.sort(
          (a, b) =>
            new Date(b.data.createdAt || 0).getTime() -
            new Date(a.data.createdAt || 0).getTime(),
        );
        setSavedRegistrations(loaded);
        setLoadingSaved(false);
      }
    }

    loadSaved();
    return () => {
      active = false;
    };
  }, []);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !accessToken.trim()) return;

    setLoading(true);
    setError("");
    setSearched(true);

    try {
      const data = await lookupRegistrations({
        studentEmail: email.trim().toLowerCase(),
        accessToken: accessToken.trim(),
      });
      const results = data.registrations || [];
      setRegistrations(results);
      results.forEach((r) => {
        saveRegistrationToken(r.id, accessToken.trim());
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to find registrations");
      setRegistrations([]);
    } finally {
      setLoading(false);
    }
  }

  function handleCopyLink(id: string, tokenOverride?: string) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const tok = (tokenOverride ?? accessToken).trim();
    const tokenPart = tok ? `#token=${tok}` : "";
    const url = `${origin}/status/${id}${tokenPart}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  }

  return (
    <>
      <Header />
      <main id="main-content" className="page-shell space-y-8">
        {/* Lookup Section */}
        <section className="brutal-card mx-auto max-w-2xl bg-card p-6 text-center sm:p-8">
          <span className="pill-accent">Participant Pass Portal</span>
          <h1 className="page-title mt-3">My Registrations &amp; Entry Passes</h1>
          <p className="page-subtitle mx-auto">
            View registrations saved on this device or look up any ticket using your registration email and issued access token.
          </p>

          <form
            onSubmit={handleSearch}
            className="mx-auto mt-6 flex max-w-md flex-col justify-center gap-2.5 text-left"
          >
            <div>
              <label
                htmlFor="lookup-email"
                className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-600"
              >
                Registration Email
              </label>
              <input
                id="lookup-email"
                type="email"
                required
                placeholder="student@college.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-input text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="lookup-token"
                className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-600"
              >
                Access Token
              </label>
              <input
                id="lookup-token"
                type="text"
                required
                placeholder="Access Token (issued on submission)"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                className="field-input font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-brand mt-1 w-full py-2.5 text-xs font-bold sm:whitespace-nowrap"
            >
              {loading ? "Searching..." : "Lookup Registration Pass →"}
            </button>
          </form>
        </section>

        {error && (
          <div className="mx-auto max-w-2xl rounded-lg border border-rose-300 bg-rose-50 p-4 text-center text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Email + Token Lookup Results */}
        {searched && !loading && (
          <section className="mx-auto max-w-2xl space-y-3">
            <div className="flex flex-col gap-2 px-1 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
              <span className="break-all font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                Lookup Results for {email}
              </span>
              <span className="pill-chip font-mono">
                {registrations.length} found
              </span>
            </div>

            {registrations.length === 0 ? (
              <div className="brutal-card bg-card p-8 text-center">
                <p className="text-sm font-bold text-ink">
                  No registrations found for this email and token
                </p>
                <p className="mt-1 text-xs text-zinc-600">
                  Double-check your email address and access token or explore active chapters to register.
                </p>
                <Link href="/events" className="btn-primary mt-4 text-xs">
                  Explore Events →
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {registrations.map((reg) => (
                  <article
                    key={reg.id}
                    className="brutal-card bg-card p-5"
                  >
                    <div className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:items-start min-[420px]:justify-between">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          {reg.club?.name || "Zephyr Chapter"}
                          {reg.regNo ? ` · Reg #${reg.regNo}` : ""}
                        </span>
                        <h2 className="mt-0.5 break-words font-display text-lg font-bold text-ink">
                          {reg.event?.name || "Event Registration"}
                        </h2>
                        {reg.event?.date && (
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-600">
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={11} aria-hidden="true" />
                              <span>
                                {new Date(reg.event.date).toLocaleDateString(undefined, {
                                  weekday: "short",
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                            </span>
                            {reg.event.venue && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={11} aria-hidden="true" />
                                <span className="break-words">{reg.event.venue}</span>
                              </span>
                            )}
                          </p>
                        )}
                      </div>

                      <div className="self-start">
                        <StatusIcon status={reg.status} />
                      </div>
                    </div>

                    {reg.status === "rejected" && reg.rejectionReason && (
                      <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                        <strong className="text-[10px] uppercase tracking-wider">Reason:</strong>{" "}
                        {reg.rejectionReason}
                      </div>
                    )}

                    <div className="mt-4 flex flex-col gap-3 border-t border-ink/10 pt-3 text-xs min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                      <div className="break-words font-mono text-[11px] text-zinc-500">
                        Submitted {new Date(reg.createdAt).toLocaleDateString()}
                        {reg.amount ? ` · ₹${reg.amount}` : " · Free"}
                      </div>

                      <div className="grid grid-cols-1 gap-2 min-[420px]:flex min-[420px]:items-center">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(reg.id)}
                          className="btn-secondary px-2.5 py-2 text-xs"
                        >
                          {copiedId === reg.id ? (
                            <>
                              <Check size={13} className="text-emerald-600" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={13} aria-hidden="true" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>
                        <Link
                          href={`/status/${reg.id}${accessToken.trim() ? `#token=${accessToken.trim()}` : ""}`}
                          className="btn-primary px-3 py-2 text-xs"
                        >
                          {getNextActionLabel(reg.status, undefined, reg.amount)}
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Saved Registrations From This Browser */}
        <section className="mx-auto max-w-2xl space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Saved on This Device
            </h2>
            <span className="pill-chip">
              {loadingSaved ? "Checking..." : `${savedRegistrations.length} active`}
            </span>
          </div>

          {loadingSaved ? (
            <div className="brutal-card bg-card p-6 text-center text-xs text-zinc-500">
              Checking saved registration passes...
            </div>
          ) : savedRegistrations.length === 0 ? (
            <div className="brutal-card bg-sand/60 p-6 text-center space-y-2">
              <Ticket size={22} className="mx-auto text-zinc-500" aria-hidden="true" />
              <p className="text-sm font-bold text-ink">
                No saved registrations found on this browser yet
              </p>
              <p className="text-xs text-zinc-600">
                When you register for a Zephyr event on this device, your live status and Entry Pass appear here automatically.
              </p>
              <div className="pt-2">
                <Link href="/events" className="btn-secondary px-4 py-2 text-xs">
                  Browse Zephyr Events →
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {savedRegistrations.map(({ id, token, data }) => (
                <article key={id} className="brutal-card bg-card p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        {data.club?.name || "Zephyr Chapter"}
                        {data.regNo ? ` · Reg #${data.regNo}` : ""}
                      </span>
                      <h3 className="mt-0.5 font-display text-lg font-bold text-ink">
                        {data.event?.name || "Event Registration"}
                      </h3>
                      <div className="mt-1 flex flex-wrap gap-3 font-mono text-[11px] text-zinc-600">
                        {data.event?.date && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar size={11} aria-hidden="true" />
                            <span>
                              {new Date(data.event.date).toLocaleDateString()}
                            </span>
                          </span>
                        )}
                        {data.event?.venue && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={11} aria-hidden="true" />
                            <span>{data.event.venue}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-1.5 sm:items-end">
                      <StatusIcon status={data.status} />
                      <span className="rounded border border-ink/20 bg-sand px-2 py-0.5 font-mono text-[10px] font-semibold text-ink">
                        {getPaymentLabel(data.paymentState, data.amount)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3">
                    <button
                      type="button"
                      onClick={() => handleCopyLink(id, token)}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      {copiedId === id ? (
                        <>
                          <Check size={13} className="text-emerald-600" aria-hidden="true" />
                          <span>Link Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} aria-hidden="true" />
                          <span>Copy Pass Link</span>
                        </>
                      )}
                    </button>

                    <Link
                      href={`/status/${id}#token=${token}`}
                      className="btn-brand px-3.5 py-1.5 text-xs font-bold"
                    >
                      {getNextActionLabel(data.status, data.paymentState, data.amount)}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
