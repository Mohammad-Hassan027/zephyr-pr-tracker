"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  checkDuplicateRegistration,
  submitRegistration,
} from "@/lib/api/registrations";
import {
  confirmPaymentAttempt,
  createPaymentOrder,
  getPublicPaymentConfig,
  getRegistrationPaymentStatus,
} from "@/lib/api/payments";
import { openRazorpayCheckoutModal } from "@/lib/razorpay-checkout";
import {
  createInitialPaymentUiState,
  getCheckoutMode,
  reducePaymentUiState,
  sanitizeClientPaymentError,
} from "@/lib/payment-flow";
import { saveRegistrationToken } from "@/lib/registration-token";
import {
  isEventPubliclyVisible,
  isEventRegistrationOpen,
} from "@/lib/event-lifecycle";
import {
  getRegistrationFormState,
  isEventAtCapacity,
} from "@/lib/register-form-state";
import type { EventItem } from "@/lib/api/events";

type ClubDetails = {
  name: string;
  slug: string;
};

export default function RegisterForm({
  club,
  events: initialEvents,
  clubSlug,
  initialReferralCode = "",
  initialEventSlug = "",
  initialEmail = "",
  initialName = "",
}: {
  club: ClubDetails;
  events: EventItem[];
  clubSlug: string;
  initialReferralCode?: string;
  initialEventSlug?: string;
  initialEmail?: string;
  initialName?: string;
}) {
  const router = useRouter();

  const { data: events = initialEvents } = useQuery<EventItem[]>({
    queryKey: ["club-events", clubSlug],
    queryFn: async () => {
      const res = await fetch(
        `/api/events?club=${encodeURIComponent(clubSlug)}`,
        { cache: "no-store" },
      );
      if (!res.ok) return initialEvents;
      const raw = await res.json();
      return (Array.isArray(raw) ? raw : []).filter((ev) =>
        isEventPubliclyVisible(ev),
      );
    },
    initialData: initialEvents,
    initialDataUpdatedAt: 0,
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });

  const [form, setForm] = useState({
    studentName: initialName,
    studentEmail: initialEmail,
    studentPhone: "",
    college: "",
    amount: "",
    eventSlug: initialEventSlug,
    referralCode: initialReferralCode,
  });
  const [participationType, setParticipationType] = useState<"individual" | "team">(
    "individual",
  );
  const [teamName, setTeamName] = useState("");
  const [teamMembers, setTeamMembers] = useState<
    Array<{ name: string; email: string; phone: string }>
  >([]);
  const isSubmittingRef = useRef<boolean>(false);

  const [status, setStatus] = useState<"idle" | "submitting" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [conflictRegId, setConflictRegId] = useState<string | null>(null);

  const [paymentUi, setPaymentUi] = useState(createInitialPaymentUiState);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: gatewayConfig = null } = useQuery({
    queryKey: ["public-payment-config"],
    queryFn: () => getPublicPaymentConfig().catch(() => null),
    staleTime: 60_000,
  });

  const [duplicateCheck, setDuplicateCheck] = useState<{
    checking: boolean;
    exists: boolean;
    status?: string;
    regNo?: string | null;
  }>({
    checking: false,
    exists: false,
  });

  const {
    registerableEvents,
    openingSoonEvents,
    hasOpenEvents,
    selectedEvent,
    selectedEventStatus,
    isSelectedEventFull,
    isSelectedEventWaitlist,
    requestedEventOpeningSoon,
    requestedEventWasClosed,
    preservedReferralCode,
    clubDirectoryHref,
    clubSelectorHref,
    canSubmit,
  } = getRegistrationFormState({
    events,
    selectedEventSlug: form.eventSlug,
    referralCode: form.referralCode,
    initialEventSlug,
    isEventOpen: (ev) => isEventRegistrationOpen(ev),
  });

  // Auto-fill amount or update fee hint when event changes
  useEffect(() => {
    if (selectedEvent && selectedEvent.fee !== undefined && selectedEvent.fee !== null) {
      if (!form.amount || form.amount === "0") {
        setForm((prev) => ({ ...prev, amount: String(selectedEvent.fee || 0) }));
      }
    }
  }, [selectedEvent]);

  // Duplicate pre-check when email and eventSlug are entered
  useEffect(() => {
    let active = true;
    const email = form.studentEmail.trim().toLowerCase();
    const eventSlug = form.eventSlug.trim();

    if (!email || !eventSlug || !email.includes("@")) {
      setDuplicateCheck({ checking: false, exists: false });
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setDuplicateCheck((prev) => ({ ...prev, checking: true }));
        const res = await checkDuplicateRegistration({
          clubSlug,
          eventSlug,
          studentEmail: email,
        });
        if (!active) return;
        if (res.exists) {
          setDuplicateCheck({
            checking: false,
            exists: true,
            status: res.status,
            regNo: res.regNo,
          });
        } else {
          setDuplicateCheck({ checking: false, exists: false });
        }
      } catch (_e) {
        if (active) setDuplicateCheck({ checking: false, exists: false });
      }
    }, 400);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.studentEmail, form.eventSlug, clubSlug]);

  const checkoutMode = getCheckoutMode({
    eventFee: selectedEvent?.fee ?? 0,
    isWaitlist: isSelectedEventWaitlist,
    gatewayConfig,
  });

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  async function startRazorpayPaymentFlow(registrationId: string, accessToken: string) {
    setPaymentUi((prev) => reducePaymentUiState(prev, { type: "ORDER_CREATING" }));

    try {
      const orderRes = await createPaymentOrder(registrationId, accessToken);
      setPaymentUi((prev) =>
        reducePaymentUiState(prev, {
          type: "ORDER_CREATED",
          registrationId,
          accessToken,
          paymentId: orderRes.paymentId,
          orderId: orderRes.orderId,
          amountMinor: orderRes.amountMinor,
          currency: orderRes.currency,
        }),
      );

      let settledFromModal = false;
      const opened = await openRazorpayCheckoutModal(
        {
          key: orderRes.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "",
          amount: orderRes.amountMinor,
          currency: orderRes.currency,
          name: orderRes.checkout.name,
          description: orderRes.checkout.description,
          order_id: orderRes.orderId,
          prefill: orderRes.checkout.prefill,
          notes: orderRes.checkout.notes,
          handler: async (rzpResponse) => {
            settledFromModal = true;
            setPaymentUi((prev) =>
              reducePaymentUiState(prev, { type: "CALLBACK_VERIFYING" }),
            );
            try {
              const confirmRes = await confirmPaymentAttempt(
                registrationId,
                rzpResponse,
                accessToken,
              );
              if (confirmRes.paymentState === "paid") {
                setPaymentUi((prev) =>
                  reducePaymentUiState(prev, { type: "PAYMENT_PAID" }),
                );
                router.push(`/status/${registrationId}?submitted=1#token=${accessToken}`);
                return;
              }

              setPaymentUi((prev) =>
                reducePaymentUiState(prev, { type: "WEBHOOK_PENDING" }),
              );

              let attempts = 0;
              const pollStatus = async () => {
                attempts++;
                try {
                  const st = await getRegistrationPaymentStatus(
                    registrationId,
                    accessToken,
                  );
                  if (st.paymentState === "paid") {
                    setPaymentUi((prev) =>
                      reducePaymentUiState(prev, { type: "PAYMENT_PAID" }),
                    );
                    router.push(`/status/${registrationId}?submitted=1#token=${accessToken}`);
                    return;
                  }
                  if (st.paymentState === "failed") {
                    setPaymentUi((prev) =>
                      reducePaymentUiState(prev, {
                        type: "PAYMENT_FAILED",
                        error:
                          st.payment?.failureMessageSafe ||
                          "Payment failed. Please retry.",
                      }),
                    );
                    isSubmittingRef.current = false;
                    return;
                  }
                } catch {
                  // Ignore transient polling errors
                }

                if (attempts < 4) {
                  pollTimerRef.current = setTimeout(pollStatus, 2000);
                } else {
                  router.push(`/status/${registrationId}?submitted=1#token=${accessToken}`);
                }
              };
              pollTimerRef.current = setTimeout(pollStatus, 1500);
            } catch (cbErr) {
              isSubmittingRef.current = false;
              setPaymentUi((prev) =>
                reducePaymentUiState(prev, {
                  type: "PAYMENT_FAILED",
                  error: cbErr,
                }),
              );
            }
          },
          modal: {
            ondismiss: () => {
              if (!settledFromModal) {
                isSubmittingRef.current = false;
                setPaymentUi((prev) =>
                  reducePaymentUiState(prev, { type: "CHECKOUT_CANCELLED" }),
                );
              }
            },
          },
        },
        (failureReason) => {
          settledFromModal = true;
          isSubmittingRef.current = false;
          setPaymentUi((prev) =>
            reducePaymentUiState(prev, {
              type: "PAYMENT_FAILED",
              error: failureReason,
            }),
          );
        },
      );

      if (!opened) {
        isSubmittingRef.current = false;
        setPaymentUi((prev) =>
          reducePaymentUiState(prev, {
            type: "PAYMENT_FAILED",
            error: "Unable to load Razorpay Checkout script. Please check your connection and retry.",
          }),
        );
      }
    } catch (err) {
      isSubmittingRef.current = false;
      setPaymentUi((prev) =>
        reducePaymentUiState(prev, {
          type: "PAYMENT_FAILED",
          registrationId,
          accessToken,
          error: err,
        }),
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (duplicateCheck.exists) {
      router.push("/my-registrations");
      return;
    }

    if (!hasOpenEvents || !canSubmit || !selectedEvent) {
      setErrorMsg(
        openingSoonEvents.some((ev) => ev.slug === form.eventSlug)
          ? "Registration for this event has not opened yet."
          : !hasOpenEvents
            ? "No open events are accepting registrations for this club."
            : "Registration for this event is closed.",
      );
      setStatus("error");
      return;
    }

    if (checkoutMode === "unavailable") {
      setErrorMsg("Razorpay Checkout is not configured for this event. Please try again later.");
      setStatus("error");
      return;
    }

    if (checkoutMode === "razorpay") {
      isSubmittingRef.current = true;
      setErrorMsg("");
      setConflictRegId(null);

      try {
        let regId = paymentUi.registrationId;
        let regToken = paymentUi.accessToken;

        if (!regId || !regToken) {
          setStatus("submitting");
          const res = await submitRegistration({
            ...form,
            amount: String(selectedEvent.fee || 0),
            clubSlug,
            joinWaitlist: false,
            paymentMethod: "razorpay",
            participationType,
            teamName: participationType === "team" ? teamName : undefined,
            teamMembers:
              participationType === "team" ? teamMembers : undefined,
          });
          regId = res.id;
          regToken = res.accessToken;
          if (regToken) {
            saveRegistrationToken(regId, regToken);
          }
          setPaymentUi((prev) => ({
            ...prev,
            registrationId: regId,
            accessToken: regToken,
          }));
        }

        setStatus("idle");
        await startRazorpayPaymentFlow(regId, regToken || "");
      } catch (err: any) {
        isSubmittingRef.current = false;
        setStatus("error");
        setConflictRegId(
          err?.registrationId || err?.payload?.registrationId || null,
        );
        setErrorMsg(
          sanitizeClientPaymentError(
            err,
            "Registration could not be started. Please verify fields and try again.",
          ),
        );
      }
      return;
    }

    isSubmittingRef.current = true;
    setErrorMsg("");
    setConflictRegId(null);
    setStatus("submitting");

    try {
      const res = await submitRegistration({
        ...form,
        clubSlug,
        joinWaitlist: isSelectedEventWaitlist,
        participationType,
        teamName: participationType === "team" ? teamName : undefined,
        teamMembers: participationType === "team" ? teamMembers : undefined,
      });

      if (res.accessToken) {
        saveRegistrationToken(res.id, res.accessToken);
        router.push(`/status/${res.id}?submitted=1#token=${res.accessToken}`);
      } else {
        router.push(`/status/${res.id}?submitted=1`);
      }
    } catch (err: any) {
      isSubmittingRef.current = false;
      setStatus("error");
      setConflictRegId(
        err?.registrationId || err?.payload?.registrationId || null,
      );
      setErrorMsg(err instanceof Error ? err.message : "Submission failed. Please verify fields and try again.");
    }
  }

  const isSubmitting = status === "submitting";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl items-center justify-center p-3 py-5 sm:p-6 lg:p-8">
      <div className="w-full space-y-5">
        <div className="surface-card p-5 sm:p-7">
          <div className="flex flex-col gap-2 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
            <span className="pill-chip max-w-full break-words">{club.name}</span>
            <Link
              href="/events"
              className="inline-flex min-h-8 items-center self-start text-xs font-medium text-zinc-500 transition hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              ← Back to events
            </Link>
          </div>
          <h1 className="page-title mt-2">Event Registration</h1>
          <p className="page-subtitle">
            {hasOpenEvents
              ? "Fill in your participation details and submit your registration. Free entries are confirmed automatically; paid entries use Razorpay Checkout."
              : `No open events are currently accepting registrations for ${club.name}.`}
          </p>
        </div>

        {!hasOpenEvents ? (
          <section className="surface-card space-y-4 p-5 sm:p-7">
            {requestedEventWasClosed && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/90 p-4 text-xs text-amber-900 space-y-1.5">
                <p className="font-semibold text-amber-950">
                  {requestedEventOpeningSoon
                    ? "Registration for this event has not opened yet."
                    : "Registration for this event is closed."}
                </p>
                <p className="text-[11px] text-amber-800">
                  {requestedEventOpeningSoon
                    ? "This event is opening soon. Please check back once the registration window starts."
                    : "The requested event is no longer accepting registrations or its date has passed."}
                </p>
              </div>
            )}

            <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500 space-y-2.5">
              <p className="text-sm font-semibold text-zinc-900">
                No open events available right now.
              </p>
              <p>
                {club.name} has no open events accepting registrations at this moment.
              </p>
              {preservedReferralCode && (
                <div className="pt-1">
                  <span className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50 px-2.5 py-1 font-mono text-[11px] font-medium text-brand-700">
                    Referral code preserved: {preservedReferralCode}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link
                href={clubDirectoryHref}
                className="btn-primary flex-1 py-2.5 text-center text-xs font-semibold"
              >
                ← Return to Clubs Directory
              </Link>
              <Link
                href={clubSelectorHref}
                className="btn-secondary flex-1 py-2.5 text-center text-xs font-semibold"
              >
                {preservedReferralCode ? "Use Referral with Another Club →" : "Choose Another Club →"}
              </Link>
            </div>
          </section>
        ) : (
        <form
          onSubmit={handleSubmit}
          className="surface-card space-y-6 p-5 sm:p-7"
        >
          {/* Section 1: Participant Identity */}
          <div className="space-y-3.5">
            <div className="flex items-start gap-2 border-b border-zinc-100 pb-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-zinc-900 text-[10px] font-mono font-bold text-white">
                1
              </span>
              <h2 className="min-w-0 break-words text-xs font-semibold uppercase tracking-wider text-zinc-600">
                Participant Information
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field
                label="Full Name"
                required
                placeholder="e.g. Rahul Sharma"
                value={form.studentName}
                onChange={(v) => setForm({ ...form, studentName: v })}
              />
              <Field
                label="Email Address"
                type="email"
                required
                placeholder="student@college.edu"
                value={form.studentEmail}
                onChange={(v) => setForm({ ...form, studentEmail: v })}
              />
              <Field
                label="WhatsApp / Phone"
                placeholder="+91 98765 43210"
                value={form.studentPhone}
                onChange={(v) => setForm({ ...form, studentPhone: v })}
              />
              <Field
                label="College / Institution"
                placeholder="e.g. MIT Pune"
                value={form.college}
                onChange={(v) => setForm({ ...form, college: v })}
              />
            </div>
          </div>

          {/* Section 2: Event Choice */}
          <div className="space-y-3.5">
            <div className="flex items-start gap-2 border-b border-zinc-100 pb-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-zinc-900 text-[10px] font-mono font-bold text-white">
                2
              </span>
              <h2 className="min-w-0 break-words text-xs font-semibold uppercase tracking-wider text-zinc-600">
                Select Event ({club.name})
              </h2>
            </div>

            {requestedEventWasClosed && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/90 p-4 text-xs text-amber-900 space-y-2">
                <p className="font-semibold text-amber-950">
                  {requestedEventOpeningSoon
                    ? "Registration for this event has not opened yet."
                    : "Registration for this event is closed."}
                </p>
                <p className="text-[11px] text-amber-800">
                  {requestedEventOpeningSoon
                    ? "This event is opening soon. Please select another open event below or check back later."
                    : "The requested event is no longer accepting registrations or its date has passed. Please select an active open event below or browse other clubs."}
                </p>
                <div className="pt-1">
                  <Link href="/clubs" className="btn-secondary text-xs px-3 py-1.5 inline-block">
                    ← Browse Clubs Directory
                  </Link>
                </div>
              </div>
            )}

              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">
                  Event Selection
                </label>
                <select
                  required
                  value={form.eventSlug}
                  onChange={(e) => setForm({ ...form, eventSlug: e.target.value })}
                  className="field-input text-sm"
                >
                  <option value="">Choose an event</option>
                  {registerableEvents.map((ev) => {
                    const hasCap = ev.capacity !== null && ev.capacity !== undefined;
                    const remaining = hasCap
                      ? Math.max(0, Number(ev.capacity) - (ev.approvedCount ?? 0))
                      : null;
                    const full = isEventAtCapacity(ev);
                    const seatText = full
                      ? ev.waitlistEnabled === false
                        ? "Full"
                        : "Full — Waitlist"
                      : hasCap
                        ? `${remaining} seats left`
                        : null;
                    const feeText = ev.fee ? `₹${ev.fee}` : "Free entry";
                    return (
                      <option key={ev.slug} value={ev.slug}>
                        {ev.name} ({feeText}{seatText ? ` · ${seatText}` : ""})
                      </option>
                    );
                  })}
                  {openingSoonEvents.map((ev) => (
                    <option key={ev.slug} value={ev.slug} disabled>
                      {ev.name} · Opening soon
                    </option>
                  ))}
                </select>
              </div>

            {selectedEvent && (
              <div className="rounded-lg border border-zinc-200/90 bg-zinc-50/70 p-3.5 text-xs text-zinc-600 space-y-1.5 font-sans">
                <div className="flex flex-col gap-2 font-semibold text-zinc-900 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                  <span className="min-w-0 break-words">{selectedEvent.name}</span>
                  <div className="flex flex-wrap items-center gap-1.5 self-start">
                    {selectedEvent.capacity !== null && selectedEvent.capacity !== undefined && (
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          isSelectedEventFull
                            ? "border-purple-200 bg-purple-50 text-purple-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {isSelectedEventFull
                          ? "Full · Waitlist Open"
                          : `${Math.max(0, Number(selectedEvent.capacity) - (selectedEvent.approvedCount ?? 0))} / ${selectedEvent.capacity} seats left`}
                      </span>
                    )}
                    <span className="rounded border border-brand-200/60 bg-brand-50 px-2 py-0.5 font-mono text-brand-700">
                      {selectedEvent.fee ? `₹${selectedEvent.fee}` : "Free"}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-500 font-mono">
                  {selectedEvent.venue && <span className="break-words">📍 {selectedEvent.venue}</span>}
                  {selectedEvent.date && (
                    <span>📅 {new Date(selectedEvent.date).toLocaleDateString()}</span>
                  )}
                </div>
                {selectedEvent.description && (
                  <p className="mt-1 text-[11px] text-zinc-500 border-t border-zinc-200/60 pt-1.5 leading-relaxed font-sans">
                    {selectedEvent.description}
                  </p>
                )}
              </div>
            )}

            {isSelectedEventWaitlist && (
              <div className="rounded-lg border border-purple-200 bg-purple-50/90 p-3.5 text-xs text-purple-900 space-y-1">
                <p className="font-semibold text-purple-950">
                  Event at Maximum Capacity — Joining Waitlist
                </p>
                <p className="text-[11px] text-purple-800 leading-relaxed">
                  All confirmed seats are currently filled. Submitting will place you in the waitlist queue
                  {(selectedEvent?.waitlistedCount ?? 0) > 0
                    ? ` (${selectedEvent?.waitlistedCount} currently waiting)`
                    : ""}
                  . You will be promoted automatically if a spot opens. Paid events require Razorpay Checkout after promotion.
                </p>
              </div>
            )}

            {duplicateCheck.exists && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3.5 text-xs text-amber-900 space-y-2">
                <p className="font-semibold">
                  ⚠️ Existing registration detected for this email &amp; event!
                </p>
                <p className="text-[11px]">
                  Status: <strong className="capitalize font-mono">{duplicateCheck.status || "Pending"}</strong>
                  {duplicateCheck.regNo ? ` · Reg No: ${duplicateCheck.regNo}` : ""}
                </p>
                <Link
                  href="/my-registrations"
                  className="btn-primary px-3 py-2 text-xs"
                >
                  Lookup Your Status Pass →
                </Link>
              </div>
            )}

            {/* Participation Type & Team Roster */}
            <div className="space-y-3 rounded-lg border border-zinc-200/90 bg-zinc-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-zinc-900">
                    Participation Format
                  </p>
                  {selectedEvent?.teamSize && (
                    <p className="font-mono text-[11px] text-zinc-500">
                      Event rule: {selectedEvent.teamSize}
                    </p>
                  )}
                </div>
                <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5" role="group" aria-label="Participation format">
                  <button
                    type="button"
                    aria-pressed={participationType === "individual"}
                    onClick={() => setParticipationType("individual")}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      participationType === "individual"
                        ? "bg-zinc-900 text-white"
                        : "text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    Individual
                  </button>
                  <button
                    type="button"
                    aria-pressed={participationType === "team"}
                    onClick={() => {
                      setParticipationType("team");
                      if (teamMembers.length === 0) {
                        setTeamMembers([{ name: "", email: "", phone: "" }]);
                      }
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      participationType === "team"
                        ? "bg-zinc-900 text-white"
                        : "text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    Team / Squad
                  </button>
                </div>
              </div>

              {participationType === "team" && (
                <div className="space-y-3 border-t border-zinc-200/70 pt-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600">
                      Team / Squad Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. ByteBuilders TCET"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      className="field-input text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Additional Teammates ({teamMembers.length})
                      </span>
                      {teamMembers.length < 6 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTeamMembers((prev) => [
                              ...prev,
                              { name: "", email: "", phone: "" },
                            ])
                          }
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          + Add Teammate
                        </button>
                      )}
                    </div>

                    {teamMembers.map((member, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-200 bg-white p-2.5 sm:grid-cols-3"
                      >
                        <input
                          type="text"
                          required
                          placeholder={`Teammate ${idx + 2} name`}
                          value={member.name}
                          onChange={(e) => {
                            const next = [...teamMembers];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setTeamMembers(next);
                          }}
                          className="field-input text-xs"
                        />
                        <input
                          type="email"
                          required
                          placeholder="Email"
                          value={member.email}
                          onChange={(e) => {
                            const next = [...teamMembers];
                            next[idx] = { ...next[idx], email: e.target.value };
                            setTeamMembers(next);
                          }}
                          className="field-input text-xs"
                        />
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="Phone (opt)"
                            value={member.phone}
                            onChange={(e) => {
                              const next = [...teamMembers];
                              next[idx] = { ...next[idx], phone: e.target.value };
                              setTeamMembers(next);
                            }}
                            className="field-input text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTeamMembers((prev) =>
                                prev.filter((_, mIdx) => mIdx !== idx),
                              )
                            }
                            aria-label={`Remove teammate ${idx + 2}`}
                            className="rounded-lg border border-zinc-200 px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Referral & Payment */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2">
              <div className="flex items-start gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-zinc-900 text-[10px] font-mono font-bold text-white">
                  3
                </span>
                <h2 className="min-w-0 break-words text-xs font-semibold uppercase tracking-wider text-zinc-600">
                  Payment &amp; Referral
                </h2>
              </div>

            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">
                  PR Referral Code (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. AMAN126"
                  value={form.referralCode}
                  onChange={(e) => setForm({ ...form, referralCode: e.target.value })}
                  className="field-input text-sm uppercase font-mono"
                />
              </div>

            </div>

            {checkoutMode === "razorpay" && selectedEvent && (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-zinc-900">
                  <span>Order Summary (Server-Verified Fee)</span>
                  <span className="font-mono text-sm text-brand-700">
                    ₹{selectedEvent.fee} INR
                  </span>
                </div>
                <dl className="grid grid-cols-1 gap-1.5 border-t border-zinc-200/70 pt-2 text-[11px] sm:grid-cols-2">
                  <div>
                    <dt className="text-zinc-400 font-mono uppercase text-[10px]">Event</dt>
                    <dd className="font-medium text-zinc-800">{selectedEvent.name}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-400 font-mono uppercase text-[10px]">Participant</dt>
                    <dd className="font-medium text-zinc-800">
                      {form.studentName || "—"} ({form.studentEmail || "—"})
                    </dd>
                  </div>
                </dl>
                <p className="text-[11px] text-zinc-500">
                  Clicking pay opens Razorpay Checkout. Final confirmation is granted strictly by verified server webhook.
                </p>

                {paymentUi.phase !== "idle" && (
                  <div
                    className={`rounded-md border px-3 py-2 text-xs space-y-2 ${
                      paymentUi.phase === "failed"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : paymentUi.phase === "pending_webhook" ||
                            paymentUi.phase === "verifying_callback" ||
                            paymentUi.phase === "creating_order" ||
                            paymentUi.phase === "checkout_open"
                          ? "border-amber-200 bg-amber-50 text-amber-900"
                          : "border-zinc-200 bg-white text-zinc-700"
                    }`}
                  >
                    <p className="font-medium">
                      {paymentUi.error || paymentUi.message}
                    </p>
                    {paymentUi.registrationId && paymentUi.canRetry && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            startRazorpayPaymentFlow(
                              paymentUi.registrationId!,
                              paymentUi.accessToken || "",
                            )
                          }
                          className="btn-primary px-3 py-1.5 text-[11px]"
                        >
                          Retry Payment →
                        </button>
                        <Link
                          href={`/status/${paymentUi.registrationId}${paymentUi.accessToken ? `#token=${paymentUi.accessToken}` : ""}`}
                          className="btn-secondary px-3 py-1.5 text-[11px]"
                        >
                          View Status Page →
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {checkoutMode === "unavailable" && Number(selectedEvent?.fee || 0) > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Razorpay Checkout is currently unavailable. Paid-event registration is disabled until payment is configured.
              </p>
            )}
            {checkoutMode === "waitlist" && Number(selectedEvent?.fee || 0) > 0 && (
              <p className="rounded-lg border border-purple-200 bg-purple-50 p-3 text-xs text-purple-900">
                You can join the waitlist now. If promoted, you will complete payment securely with Razorpay Checkout.
              </p>
            )}
          </div>

          {status === "error" && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 space-y-1">
              <p>{errorMsg}</p>
              {conflictRegId && (
                <Link
                  href={`/status/${conflictRegId}`}
                  className="block min-h-8 font-semibold text-brand-600 hover:underline"
                >
                  View your existing registration status →
                </Link>
              )}
            </div>
          )}

            <p className="rounded-lg border border-zinc-200/80 bg-zinc-50 px-3 py-2 text-[11px] leading-relaxed text-zinc-600">
              Cancellation &amp; Organizer Policy: Carry your college ID and digital QR Entry Pass at check-in. Refunds or slot transfers for paid events follow the host chapter&apos;s published rules and Razorpay reconciliation timelines.
            </p>

            <button
              type="submit"
              disabled={isSubmitting || paymentUi.phase === "creating_order" || paymentUi.phase === "verifying_callback" || !canSubmit || checkoutMode === "unavailable"}
              className="btn-primary w-full py-2.5 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {status === "submitting"
                  ? "Recording registration..."
                  : paymentUi.phase === "creating_order"
                    ? "Initializing Razorpay order..."
                    : paymentUi.phase === "verifying_callback"
                      ? "Verifying payment callback..."
                      : duplicateCheck.exists
                        ? "View Existing Status →"
                        : !selectedEvent
                          ? openingSoonEvents.some((ev) => ev.slug === form.eventSlug)
                            ? "Registration Opens Soon"
                            : "Select an Event to Continue"
                          : isSelectedEventWaitlist
                            ? "Join Waitlist →"
                            : selectedEventStatus !== "open"
                              ? "Registration Closed for this Event"
                              : checkoutMode === "razorpay"
                                ? `Pay ₹${selectedEvent.fee} with Razorpay →`
                                : "Submit Registration →"}
            </button>
        </form>
        )}
      </div>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  placeholder = "",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-500 mb-1">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <input
        type={type}
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field-input text-sm"
      />
    </div>
  );
}
