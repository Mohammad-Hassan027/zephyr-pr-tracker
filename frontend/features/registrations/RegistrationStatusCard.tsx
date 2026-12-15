"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  Key,
  MapPin,
  Printer,
  Ticket,
} from "@/lib/icons";
import StatusIcon from "@/components/icons/StatusIcon";
import RegistrationTimeline from "@/components/RegistrationTimeline";
import type { EntryPassData, PaymentState, RegistrationStatus } from "@/lib/api/types";
import {
  cancelRegistrationByParticipant,
  resubmitRegistration,
  rotateRegistrationAccessToken,
  uploadPaymentScreenshot,
} from "@/lib/api/registrations";
import {
  confirmPaymentAttempt,
  createPaymentOrder,
  getPublicPaymentConfig,
  getRegistrationPaymentStatus,
} from "@/lib/api/payments";
import { openRazorpayCheckoutModal } from "@/lib/razorpay-checkout";
import {
  getPaymentStateDisplay,
  sanitizeClientPaymentError,
} from "@/lib/payment-flow";
import { getEntryPass } from "@/lib/api/check-in";
import {
  resolveRegistrationToken,
  saveRegistrationToken,
} from "@/lib/registration-token";
import {
  buildConfirmationReceiptHtml,
  getConfirmationFlowViewModel,
} from "@/lib/confirmation-flow";

interface RegistrationStatusCardProps {
  data: RegistrationStatus;
  isLiveConnected: boolean;
  copied: boolean;
  accessToken?: string;
  justSubmitted?: boolean;
  onCopy: () => void;
  onWhatsAppShare: () => void;
}

export function RegistrationStatusCard({
  data,
  isLiveConnected,
  copied,
  accessToken = "",
  justSubmitted = false,
  onCopy,
  onWhatsAppShare,
}: RegistrationStatusCardProps) {
  // Resubmission state
  const [showEditForm, setShowEditForm] = useState(false);
  const [studentName, setStudentName] = useState(data.studentName || "");
  const [studentPhone, setStudentPhone] = useState(data.studentPhone || "");
  const [college, setCollege] = useState(data.college || "");
  const [amount, setAmount] = useState(data.amount ? String(data.amount) : "0");
  const [utr, setUtr] = useState(data.utr || "");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resubmitError, setResubmitError] = useState<string | null>(null);
  const [resubmitSuccess, setResubmitSuccess] = useState(false);

  // Entry pass QR data
  const [entryPass, setEntryPass] = useState<EntryPassData | null>(null);
  const [passLoading, setPassLoading] = useState(false);

  // Cancellation state
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [localCancelledData, setLocalCancelledData] =
    useState<RegistrationStatus | null>(null);

  // Credentials & timeline UI state
  const [copiedField, setCopiedField] = useState<"id" | "token" | null>(null);
  const [showToken, setShowToken] = useState(Boolean(justSubmitted));
  const [showTimeline, setShowTimeline] = useState(false);
  const [rotatedToken, setRotatedToken] = useState<string>("");
  const [rotatingToken, setRotatingToken] = useState(false);
  const [rotateFeedback, setRotateFeedback] = useState<string | null>(null);

  // Gateway payment status & retry state
  const [livePaymentState, setLivePaymentState] = useState<PaymentState | null>(null);
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gatewayMessage, setGatewayMessage] = useState<string | null>(null);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);

  const effectiveData = localCancelledData || data;
  const resolvedToken =
    rotatedToken ||
    accessToken ||
    (effectiveData.id ? resolveRegistrationToken(effectiveData.id) : "") ||
    "";
  const effectivePaymentState =
    livePaymentState || effectiveData.paymentState || "pending";

  const vm = getConfirmationFlowViewModel(
    { ...effectiveData, paymentState: effectivePaymentState },
    {
      accessToken: resolvedToken,
      justSubmitted,
    },
  );

  useEffect(() => {
    getPublicPaymentConfig()
      .then((cfg) => setRazorpayConfigured(Boolean(cfg?.configured)))
      .catch(() => setRazorpayConfigured(false));
  }, []);

  useEffect(() => {
    if (
      !effectiveData.id ||
      Number(effectiveData.amount ?? 0) <= 0 ||
      !["pending", "manual_review"].includes(effectivePaymentState) ||
      ["cancelled", "rejected", "waitlisted"].includes(effectiveData.status)
    ) {
      return;
    }

    let active = true;
    const poll = async () => {
      try {
        const st = await getRegistrationPaymentStatus(
          effectiveData.id!,
          resolvedToken || undefined,
        );
        if (!active) return;
        if (st.paymentState) {
          setLivePaymentState(st.paymentState);
        }
      } catch {
        // Ignore silent background poll failures
      }
    };

    const timer = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [
    effectiveData.id,
    effectiveData.amount,
    effectiveData.status,
    effectivePaymentState,
    resolvedToken,
  ]);

  async function handleGatewayRetryPayment() {
    if (!effectiveData.id || gatewayBusy) return;
    setGatewayBusy(true);
    setGatewayError(null);
    setGatewayMessage("Creating secure Razorpay payment order...");

    try {
      const orderRes = await createPaymentOrder(
        effectiveData.id,
        resolvedToken || undefined,
      );
      let callbackHandled = false;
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
            callbackHandled = true;
            setGatewayMessage("Verifying payment callback...");
            try {
              const confirmRes = await confirmPaymentAttempt(
                effectiveData.id!,
                rzpResponse,
                resolvedToken || undefined,
              );
              setLivePaymentState(confirmRes.paymentState);
              setGatewayMessage(
                confirmRes.paymentState === "paid"
                  ? "Payment verified and captured."
                  : "Payment verification pending",
              );
            } catch (cbErr) {
              setGatewayError(sanitizeClientPaymentError(cbErr));
              setGatewayMessage(null);
            } finally {
              setGatewayBusy(false);
            }
          },
          modal: {
            ondismiss: () => {
              if (!callbackHandled) {
                setGatewayBusy(false);
                setGatewayMessage("Checkout cancelled. You can retry payment anytime.");
              }
            },
          },
        },
        (failMsg) => {
          callbackHandled = true;
          setGatewayBusy(false);
          setGatewayError(sanitizeClientPaymentError(failMsg));
          setGatewayMessage(null);
        },
      );

      if (!opened) {
        setGatewayBusy(false);
        setGatewayError("Unable to load Razorpay Checkout script.");
        setGatewayMessage(null);
      }
    } catch (err) {
      setGatewayBusy(false);
      setGatewayError(sanitizeClientPaymentError(err));
      setGatewayMessage(null);
    }
  }

  useEffect(() => {
    if (effectiveData.status === "approved" && effectiveData.id) {
      setPassLoading(true);
      const token = resolvedToken || undefined;
      getEntryPass(effectiveData.id, token)
        .then((res) => setEntryPass(res))
        .catch((err) => console.warn("Could not load entry pass QR:", err.message))
        .finally(() => setPassLoading(false));
    }
  }, [effectiveData.status, effectiveData.id, resolvedToken]);

  async function handleConfirmResubmit() {
    if (!effectiveData.id) return;
    setIsSubmitting(true);
    setResubmitError(null);

    try {
      let screenshotUrl: string | undefined;
      let screenshotPublicId: string | undefined;

      if (selectedFile) {
        const uploadRes = await uploadPaymentScreenshot(selectedFile);
        screenshotUrl = uploadRes.paymentScreenshot;
        screenshotPublicId = uploadRes.paymentScreenshotPublicId;
      }

      await resubmitRegistration(effectiveData.id, {
        studentName: studentName.trim() || undefined,
        studentPhone: studentPhone.trim() || undefined,
        college: college.trim() || undefined,
        amount: amount ? Number(amount) : undefined,
        utr: utr.trim() || undefined,
        paymentScreenshot: screenshotUrl,
        paymentScreenshotPublicId: screenshotPublicId,
      });

      setConfirmModalOpen(false);
      setShowEditForm(false);
      setResubmitSuccess(true);
    } catch (err: any) {
      setResubmitError(
        err.message || "Failed to resubmit corrected details. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    if (!effectiveData.id) return;
    setIsCancelling(true);
    setCancelError(null);
    try {
      const res = await cancelRegistrationByParticipant(
        effectiveData.id,
        cancelReason.trim() || undefined,
        resolvedToken || undefined,
      );
      setLocalCancelledData(
        res.data || {
          ...effectiveData,
          status: "cancelled",
          cancelledAt: new Date().toISOString(),
          cancellationReason: cancelReason.trim() || "Cancelled by participant",
        },
      );
      setCancelModalOpen(false);
    } catch (err: any) {
      setCancelError(err.message || "Failed to cancel registration.");
    } finally {
      setIsCancelling(false);
    }
  }

  function handleCopyCredential(field: "id" | "token", value: string) {
    if (typeof window === "undefined" || !value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  }

  function handleDownloadPass() {
    if (!entryPass?.qrCodeDataUrl) return;
    const a = document.createElement("a");
    a.href = entryPass.qrCodeDataUrl;
    a.download = `EntryPass-${effectiveData.regNo || effectiveData.id || "ticket"}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function handleDownloadReceipt() {
    const html = buildConfirmationReceiptHtml(effectiveData, {
      qrCodeDataUrl: entryPass?.qrCodeDataUrl || null,
    });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const identifier =
      effectiveData.regNo ||
      (effectiveData.id ? effectiveData.id.slice(-8) : "receipt");
    a.href = url;
    a.download = `Zephyr-Confirmation-${identifier}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handlePrintPass() {
    if (typeof window !== "undefined") {
      window.print();
    }
  }

  const isCheckedIn = (effectiveData as any).attendanceStatus === "present";
  const canParticipantCancel = !["cancelled", "rejected"].includes(
    effectiveData.status,
  );
  const reapplyUrl = effectiveData.club?.slug
    ? `/register/${effectiveData.club.slug}?event=${effectiveData.event?.slug || ""}&email=${encodeURIComponent(effectiveData.studentEmail || "")}&name=${encodeURIComponent(effectiveData.studentName || "")}`
    : "/clubs";

  const maskedToken = resolvedToken
    ? `${resolvedToken.slice(0, 6)}••••••••${resolvedToken.slice(-4)}`
    : "";

  return (
    <main className="page-shell max-w-2xl space-y-5 print:max-w-none print:p-0">
      {/* Post-Submission Confirmation Banner */}
      {justSubmitted && (
        <section
          className={`surface-card border p-4 sm:p-5 print:hidden ${
            effectiveData.status === "waitlisted"
              ? "border-purple-300 bg-purple-50/70"
              : "border-emerald-300 bg-emerald-50/70"
          }`}
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              size={20}
              className={`mt-0.5 shrink-0 ${
                effectiveData.status === "waitlisted"
                  ? "text-purple-700"
                  : "text-emerald-700"
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <h1 className="text-sm font-bold text-zinc-900 sm:text-base">
                {effectiveData.status === "waitlisted"
                  ? "Waitlist Registration Confirmed!"
                  : "Registration Submitted Successfully!"}
              </h1>
              <p className="text-xs leading-relaxed text-zinc-700">
                A confirmation email with your credentials and live tracking link has been sent to{" "}
                <strong className="font-mono text-zinc-900">
                  {effectiveData.studentEmail}
                </strong>
                . Bookmark this page or save your Registration ID and Access Token below.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Waitlist Promotion Alert */}
      {effectiveData.status === "needs_correction" && effectiveData.promotedAt && (
        <section className="surface-card border border-purple-300 bg-purple-50 p-4 text-xs text-purple-950 font-medium">
          🎉 You were promoted from the waitlist! Complete your payment verification below to lock in your spot.
        </section>
      )}

      {/* Primary Status & Verification Progress Card */}
      <section className="surface-card p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusIcon status={effectiveData.status} />
            {effectiveData.status === "waitlisted" && effectiveData.waitlistPosition && (
              <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-purple-800">
                Queue #{effectiveData.waitlistPosition}
              </span>
            )}
          </div>
          {isLiveConnected && (
            <span className="flex items-center gap-1.5 font-mono text-[10px] text-emerald-600 print:hidden">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              {effectiveData.status === "waitlisted" ? "LIVE WAITLIST" : "LIVE STREAM"}
            </span>
          )}
        </div>

        {/* Title & Summary */}
        <div className="space-y-1.5">
          {effectiveData.club?.name && (
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
              {effectiveData.club.name}
            </p>
          )}
          <h2 className="text-xl font-bold tracking-tight text-zinc-900">
            {effectiveData.event?.name || "Event Registration"}
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-zinc-500">
            {effectiveData.event?.date && (
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} className="shrink-0" aria-hidden="true" />
                <span>{new Date(effectiveData.event.date).toLocaleDateString()}</span>
              </span>
            )}
            {effectiveData.event?.venue && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} className="shrink-0" aria-hidden="true" />
                <span>{effectiveData.event.venue}</span>
              </span>
            )}
          </div>
        </div>

        {/* 3-Step Verification Progress Bar */}
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
          {vm.steps.map((step, idx) => {
            const dotClass =
              step.state === "done"
                ? "bg-emerald-600 text-white"
                : step.state === "current"
                  ? "bg-brand-600 text-white"
                  : step.state === "warning"
                    ? "bg-amber-500 text-white"
                    : step.state === "error"
                      ? "bg-rose-600 text-white"
                      : "bg-zinc-200 text-zinc-500";
            return (
              <div key={step.key} className="flex flex-col items-center text-center gap-1.5">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-bold ${dotClass}`}
                >
                  {step.state === "done" ? "✓" : idx + 1}
                </span>
                <span className="text-[11px] font-medium leading-tight text-zinc-700">
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Payment Verification Status Panel */}
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Payment Verification Status
            </span>
            <span className={vm.paymentStatus.badgeClass}>
              {vm.paymentStatus.label}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-zinc-600">
            {vm.paymentStatus.summary}
          </p>

          {razorpayConfigured &&
            Number(effectiveData.amount ?? 0) > 0 &&
            ["pending", "failed"].includes(effectivePaymentState) &&
            !["cancelled", "rejected", "waitlisted", "approved"].includes(
              effectiveData.status,
            ) && (
              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-2 print:hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-700">
                    {
                      getPaymentStateDisplay(effectivePaymentState, {
                        isFree: Number(effectiveData.amount ?? 0) <= 0,
                      }).label
                    }
                  </span>
                  <button
                    type="button"
                    disabled={gatewayBusy}
                    onClick={handleGatewayRetryPayment}
                    className="btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    {gatewayBusy
                      ? "Opening Checkout..."
                      : effectivePaymentState === "failed"
                        ? "Retry Razorpay Payment →"
                        : "Complete Razorpay Payment →"}
                  </button>
                </div>
                {gatewayMessage && (
                  <p className="text-[11px] font-medium text-amber-800">
                    {gatewayMessage}
                  </p>
                )}
                {gatewayError && (
                  <p className="text-[11px] font-medium text-rose-700">
                    {gatewayError}
                  </p>
                )}
              </div>
            )}

          <dl className="grid grid-cols-2 gap-3 border-t border-zinc-200/70 pt-3 text-xs sm:grid-cols-4">
            <div>
              <dt className="font-mono text-[10px] uppercase text-zinc-400">Participant</dt>
              <dd className="mt-0.5 truncate font-semibold text-zinc-900">
                {effectiveData.studentName}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase text-zinc-400">Amount</dt>
              <dd className="mt-0.5 font-mono font-bold text-zinc-900">
                {effectiveData.amount && effectiveData.amount > 0
                  ? `₹${effectiveData.amount}`
                  : "Free"}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase text-zinc-400">UTR / Ref</dt>
              <dd className="mt-0.5 truncate font-mono text-zinc-800">
                {effectiveData.utr || "—"}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase text-zinc-400">Submitted</dt>
              <dd className="mt-0.5 font-mono text-zinc-700">
                {effectiveData.createdAt
                  ? new Date(effectiveData.createdAt).toLocaleDateString()
                  : "—"}
              </dd>
            </div>
          </dl>
        </div>

        {/* Correction Form & Note (when needs_correction) */}
        {effectiveData.status === "needs_correction" && (
          <div className="space-y-4 border-t border-zinc-100 pt-4">
            <div className="rounded-lg border border-amber-300 bg-amber-50/90 p-4 text-xs space-y-1 text-amber-900">
              <div className="flex items-center gap-1.5 font-bold uppercase text-[10px] tracking-wider text-amber-800">
                <AlertTriangle size={14} className="shrink-0 text-amber-600" aria-hidden="true" />
                <span>Reviewer Correction Note</span>
              </div>
              <p className="break-words font-medium leading-relaxed">
                {effectiveData.correctionNote ||
                  "Please update your payment screenshot or UTR number."}
              </p>
            </div>

            {resubmitSuccess && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                ✓ Corrected details submitted successfully! Your submission is now under review.
              </div>
            )}

            {!showEditForm ? (
              <button
                type="button"
                onClick={() => setShowEditForm(true)}
                className="btn-primary w-full py-2.5 text-xs font-semibold"
              >
                ✏️ Edit &amp; Resubmit Payment Details
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setConfirmModalOpen(true);
                }}
                className="space-y-3 pt-2 text-xs border-t border-zinc-100"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-700">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      className="field-input mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-700">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      className="field-input mt-1 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-700">
                      College / Institution
                    </label>
                    <input
                      type="text"
                      value={college}
                      onChange={(e) => setCollege(e.target.value)}
                      className="field-input mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-700">
                      Amount Paid (₹)
                    </label>
                    <input
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="field-input mt-1 text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-700">
                    UTR / Transaction Ref
                  </label>
                  <input
                    type="text"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                    className="field-input mt-1 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-700">
                    Update Payment Screenshot
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="mt-1 block w-full text-xs text-zinc-500 file:mr-2 file:rounded-md file:border-0 file:bg-zinc-100 file:px-2.5 file:py-1.5 file:text-xs file:font-medium hover:file:bg-zinc-200"
                  />
                </div>

                {resubmitError && (
                  <div className="rounded bg-rose-50 p-2.5 text-xs text-rose-700 font-medium">
                    {resubmitError}
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowEditForm(false)}
                    className="btn-secondary flex-1 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="btn-primary flex-1 py-2 text-xs font-semibold"
                  >
                    {isSubmitting ? "Submitting..." : "Review Changes →"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Rejected Re-apply Callout */}
        {effectiveData.status === "rejected" && (
          <div className="space-y-3 border-t border-zinc-100 pt-4">
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800 space-y-1">
              <span className="font-semibold uppercase tracking-wider text-[10px]">
                Reason Provided:
              </span>
              <p className="break-words font-medium">
                {effectiveData.rejectionReason ||
                  "Payment screenshot unreadable or amount mismatch"}
              </p>
            </div>
            <Link
              href={reapplyUrl}
              className="btn-primary w-full py-2.5 text-xs font-medium block text-center"
            >
              Re-submit with Clear Screenshot →
            </Link>
          </div>
        )}
      </section>

      {/* QR Entry Pass Section (Active when approved, clear locked preview otherwise) */}
      {vm.qrPassState === "ready" ? (
        <section
          id="official-entry-pass"
          className="ticket-card shadow-elevated bg-white overflow-hidden rounded-xl border border-zinc-200"
        >
          <div className="ticket-top bg-zinc-950 p-5 text-white flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center rounded border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                {isCheckedIn ? "✓ Attended / Checked In" : "Official QR Entry Pass"}
              </span>
              <h3 className="mt-2 break-words font-sans text-lg font-bold tracking-tight text-white">
                {effectiveData.event?.name}
              </h3>
              {effectiveData.event?.venue && (
                <p className="mt-1 flex items-center gap-1 text-xs text-zinc-400 font-mono">
                  <MapPin size={12} className="text-zinc-400 shrink-0" aria-hidden="true" />
                  <span>{effectiveData.event.venue}</span>
                </p>
              )}
            </div>
            <div className="text-right shrink-0">
              <Ticket size={28} className="text-emerald-400" aria-hidden="true" />
            </div>
          </div>

          <div className="p-6 text-center bg-zinc-50/70 border-b border-dashed border-zinc-200">
            {passLoading ? (
              <div className="flex flex-col items-center justify-center py-8 space-y-2">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
                <p className="text-xs text-zinc-400 font-mono">
                  Generating secure QR pass…
                </p>
              </div>
            ) : entryPass?.qrCodeDataUrl ? (
              <div className="space-y-3">
                <div className="inline-block p-3 bg-white rounded-xl shadow-sm border border-zinc-200">
                  <img
                    src={entryPass.qrCodeDataUrl}
                    alt="Entry Pass QR Code"
                    className="w-48 h-48 mx-auto"
                  />
                </div>
                <div>
                  <p className="font-mono text-sm font-bold tracking-widest text-zinc-900">
                    {effectiveData.regNo || "CONFIRMED"}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {isCheckedIn
                      ? `Checked in at ${(effectiveData as any).checkedInAt ? new Date((effectiveData as any).checkedInAt).toLocaleTimeString() : "Event"}`
                      : "Present this QR code at the venue check-in desk."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="py-6 text-xs text-zinc-500">
                <p className="font-bold text-zinc-800 text-sm">
                  {effectiveData.regNo || "CONFIRMED"}
                </p>
                <p className="mt-1 font-mono">Registration verified successfully.</p>
              </div>
            )}
          </div>
        </section>
      ) : vm.qrPassState !== "unavailable" ? (
        <section className="surface-card border-dashed p-5 flex items-center gap-4 print:hidden">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-400">
            <Ticket size={22} aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
              QR Entry Pass Locked
            </h3>
            <p className="text-xs leading-relaxed text-zinc-500">
              {vm.qrPassState === "locked_waitlist"
                ? "Your QR entry pass will unlock automatically if you are promoted from the waitlist and confirmed."
                : "Your official Registration Number and QR Entry Pass will appear here automatically as soon as your payment is verified."}
            </p>
          </div>
        </section>
      ) : null}

      {/* Registration ID & Access Token Credentials Card */}
      <section className="surface-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Key size={14} className="text-zinc-500" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
              Registration ID &amp; Access Token
            </h3>
          </div>
          <Link
            href="/my-status"
            className="text-[11px] font-medium text-brand-600 hover:underline print:hidden"
          >
            Lookup Pass Portal →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Registration ID
              </span>
              {vm.registrationId && (
                <button
                  type="button"
                  onClick={() => handleCopyCredential("id", vm.registrationId)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:underline print:hidden"
                >
                  {copiedField === "id" ? (
                    <>
                      <Check size={12} aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <p className="break-all font-mono text-xs font-semibold text-zinc-900">
              {vm.registrationId || "—"}
            </p>
          </div>

          <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Access Token
              </span>
              {resolvedToken && (
                <div className="flex items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900"
                  >
                    <Eye size={12} aria-hidden="true" />
                    <span>{showToken ? "Hide" : "Show"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyCredential("token", resolvedToken)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:underline"
                  >
                    {copiedField === "token" ? (
                      <>
                        <Check size={12} aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy size={12} aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
            <p className="break-all font-mono text-xs font-semibold text-zinc-900">
              {resolvedToken
                ? showToken
                  ? resolvedToken
                  : maskedToken
                : "Available in your confirmation email"}
            </p>
            {effectiveData.id && (
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 print:hidden">
                <button
                  type="button"
                  disabled={rotatingToken}
                  onClick={async () => {
                    if (!effectiveData.id || rotatingToken) return;
                    setRotatingToken(true);
                    setRotateFeedback(null);
                    try {
                      const res = await rotateRegistrationAccessToken(
                        effectiveData.id,
                        resolvedToken || undefined,
                      );
                      if (res.accessToken) {
                        saveRegistrationToken(effectiveData.id, res.accessToken);
                        setRotatedToken(res.accessToken);
                        setShowToken(true);
                        setRotateFeedback("Access token rotated; older links invalidated.");
                      }
                    } catch (err: any) {
                      setRotateFeedback(err?.message || "Could not rotate token");
                    } finally {
                      setRotatingToken(false);
                    }
                  }}
                  className="text-[11px] font-medium text-zinc-600 hover:text-zinc-900 underline disabled:opacity-50"
                >
                  {rotatingToken ? "Rotating..." : "Rotate Access Token"}
                </button>
                {rotateFeedback && (
                  <span className="text-[10px] font-mono text-emerald-700">
                    {rotateFeedback}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* What Happens Next? Instructions */}
      <section className="surface-card p-5 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
          What happens next?
        </h3>
        <ol className="space-y-2 text-xs text-zinc-600">
          {vm.whatHappensNext.map((step, idx) => (
            <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 font-mono text-[10px] font-bold text-zinc-700">
                {idx + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Downloadable Confirmation/Receipt, Print, Share & Cancel Actions */}
      <section className="surface-card p-5 space-y-3 print:hidden">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleDownloadReceipt}
            className="btn-primary py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Download size={14} aria-hidden="true" />
            <span>Download Confirmation Receipt</span>
          </button>

          {entryPass?.qrCodeDataUrl ? (
            <button
              type="button"
              onClick={handleDownloadPass}
              className="btn-secondary py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Download size={14} aria-hidden="true" />
              <span>Save QR Pass Image</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePrintPass}
              className="btn-secondary py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {entryPass?.qrCodeDataUrl && (
            <button
              type="button"
              onClick={handlePrintPass}
              className="btn-secondary py-2 text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Printer size={13} aria-hidden="true" />
              <span>Print Pass</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCopy}
            className="btn-secondary py-2 text-xs font-medium"
          >
            {copied ? "✓ Copied Link" : "Copy Status Link"}
          </button>
          <button
            type="button"
            onClick={onWhatsAppShare}
            className="btn-secondary py-2 text-xs font-medium text-emerald-700"
          >
            Share WhatsApp
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2 text-xs">
          {Array.isArray(effectiveData.history) && effectiveData.history.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowTimeline((prev) => !prev)}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 hover:text-zinc-900"
            >
              <Clock size={12} aria-hidden="true" />
              <span>
                {showTimeline
                  ? "Hide Activity Log"
                  : `View Activity Log (${effectiveData.history.length})`}
              </span>
            </button>
          ) : (
            <span />
          )}

          {canParticipantCancel && (
            <button
              type="button"
              onClick={() => {
                setCancelReason("");
                setCancelError(null);
                setCancelModalOpen(true);
              }}
              className="text-[11px] font-medium text-rose-600 hover:underline"
            >
              {effectiveData.status === "waitlisted"
                ? "Leave Waitlist"
                : effectiveData.status === "approved"
                  ? "Cancel Registration & Release Seat"
                  : "Cancel Registration"}
            </button>
          )}
        </div>

        {showTimeline && Array.isArray(effectiveData.history) && (
          <div className="pt-2">
            <RegistrationTimeline
              history={effectiveData.history}
              title="Registration & Verification Timeline"
            />
          </div>
        )}
      </section>

      {/* Confirm Resubmission Modal */}
      {confirmModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel max-w-sm space-y-3 p-5">
            <h3 className="font-bold text-sm text-zinc-900">
              Confirm Resubmission
            </h3>
            <p className="text-xs text-zinc-600">
              Please verify that your updated details and screenshot are clear. Are you ready to submit for review?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={handleConfirmResubmit}
                disabled={isSubmitting}
                className="btn-primary px-3 py-1.5 text-xs font-semibold"
              >
                {isSubmitting ? "Submitting..." : "Confirm & Send"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancellation Modal */}
      {cancelModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel max-w-sm space-y-3 p-5">
            <h3 className="font-bold text-sm text-zinc-900">
              {effectiveData.status === "waitlisted"
                ? "Leave Event Waitlist?"
                : "Cancel Registration?"}
            </h3>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {effectiveData.status === "approved"
                ? "Cancelling your confirmed registration will immediately release your seat and promote the next participant on the waitlist."
                : "This will cancel your spot and cannot be undone."}
            </p>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                Reason (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Schedule conflict"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="field-input text-xs"
              />
            </div>
            {cancelError && (
              <div className="rounded bg-rose-50 p-2 text-xs text-rose-700">
                {cancelError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                disabled={isCancelling}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Keep Spot
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={isCancelling}
                className="inline-flex min-h-9 items-center justify-center rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isCancelling ? "Cancelling..." : "Confirm Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default RegistrationStatusCard;
