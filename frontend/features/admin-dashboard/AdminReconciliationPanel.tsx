"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, AlertTriangle, CheckCircle2 } from "@/lib/icons";
import {
  getAdminReconciliationQueue,
  reconcileAdminPayment,
  refundAdminPayment,
} from "@/lib/api/payments";
import type { ReconciliationQueueItem } from "@/lib/api/types";

const STATUS_OPTIONS = [
  { value: "", label: "Active & Exceptions" },
  { value: "reconciliation_required", label: "Reconciliation Required" },
  { value: "checkout_started", label: "Checkout Started" },
  { value: "authorized", label: "Authorized (Uncaptured)" },
  { value: "failed", label: "Failed" },
  { value: "captured", label: "Captured" },
  { value: "disputed", label: "Disputed" },
  { value: "refunded", label: "Refunded" },
  { value: "all", label: "All Payments" },
];

export function AdminReconciliationPanel() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const [actionModal, setActionModal] = useState<{
    mode: "reconcile" | "refund";
    item: ReconciliationQueueItem;
  } | null>(null);
  const [auditReason, setAuditReason] = useState("");
  const [refundAmountMajor, setRefundAmountMajor] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["admin-reconciliation-queue", statusFilter, page],
    queryFn: () =>
      getAdminReconciliationQueue({
        status: statusFilter || undefined,
        page,
        limit: 15,
      }),
  });

  const items = data?.items || [];
  const pagination = data?.pagination;

  async function handleConfirmAction(e: React.FormEvent) {
    e.preventDefault();
    if (!actionModal || !auditReason.trim()) return;

    setActionBusy(true);
    setFeedback(null);

    try {
      if (actionModal.mode === "reconcile") {
        const res = await reconcileAdminPayment(
          actionModal.item.id,
          auditReason.trim(),
        );
        setFeedback({
          type: "success",
          text: `Reconciled payment (${res.outcome}${res.reason ? `: ${res.reason}` : ""}).`,
        });
      } else {
        const parsedMajor = refundAmountMajor.trim()
          ? Number(refundAmountMajor.trim())
          : null;
        const amountMinor =
          parsedMajor && Number.isFinite(parsedMajor) && parsedMajor > 0
            ? Math.round(parsedMajor * 100)
            : undefined;
        const res = await refundAdminPayment(
          actionModal.item.id,
          auditReason.trim(),
          amountMinor,
        );
        setFeedback({
          type: "success",
          text: `${res.message} (Refund ID: ${res.refundId})`,
        });
      }
      setActionModal(null);
      setAuditReason("");
      setRefundAmountMajor("");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["admin-reconciliation-queue"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["admin-reconciliation-alert-count"],
        }),
      ]);
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Payment operation failed.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <section className="surface-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="pill-chip">Gateway Reconciliation</span>
          </div>
          <h2 className="mt-1.5 text-sm font-semibold uppercase tracking-wider text-zinc-900">
            Razorpay Payments &amp; Reconciliation Queue
          </h2>
          <p className="text-xs text-zinc-500">
            Monitor order captures, inspect webhook mismatches, trigger manual provider sync, and issue audited refunds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="field-input text-xs py-1.5 w-auto"
            aria-label="Filter payments by status"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || "default"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <RefreshCw
              size={13}
              className={isFetching ? "animate-spin" : ""}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 size={14} aria-hidden="true" />
          ) : (
            <AlertTriangle size={14} aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {isLoading ? (
        <div className="py-8 text-center text-xs font-mono text-zinc-400">
          Loading payment reconciliation queue...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/70 p-6 text-center text-xs text-zinc-500">
          No gateway payment records match the selected filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                <th className="py-2 pr-3">Participant / Reg</th>
                <th className="py-2 pr-3">Event</th>
                <th className="py-2 pr-3">Expected vs Received</th>
                <th className="py-2 pr-3">Provider IDs</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Webhook / Sync</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {items.map((item) => {
                const canRefund = ["captured", "partially_refunded"].includes(
                  item.internalStatus,
                );
                return (
                  <tr key={item.id} className="align-top hover:bg-zinc-50/70">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-zinc-900">
                        {item.participantName}
                      </div>
                      <div className="font-mono text-[11px] text-zinc-500">
                        {item.regNo || item.participantIdentifier}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-zinc-800">
                        {item.event?.name || "—"}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400">
                        {item.club?.name || ""}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono">
                      <div>
                        Exp: ₹{item.expectedAmountMajor} {item.currency}
                      </div>
                      <div className="text-zinc-500">
                        Rec:{" "}
                        {item.receivedAmountMajor !== null
                          ? `₹${item.receivedAmountMajor}`
                          : "—"}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] space-y-0.5">
                      <div className="text-zinc-700">
                        Ord: {item.providerOrderId || "—"}
                      </div>
                      <div className="text-zinc-500">
                        Pay: {item.providerPaymentId || "—"}
                      </div>
                    </td>
                    <td className="py-3 pr-3 space-y-1">
                      <span
                        className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          item.internalStatus === "captured"
                            ? "bg-emerald-100 text-emerald-800"
                            : item.internalStatus === "reconciliation_required" ||
                                item.internalStatus === "disputed" ||
                                item.internalStatus === "failed"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {item.internalStatus.replace(/_/g, " ")}
                      </span>
                      {item.providerStatus && (
                        <div className="font-mono text-[10px] text-zinc-500">
                          Provider: {item.providerStatus}
                        </div>
                      )}
                      {item.mismatchReason && (
                        <div className="max-w-xs text-[11px] text-rose-700">
                          {item.mismatchReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[10px] text-zinc-500 space-y-0.5">
                      <div>
                        Event: {item.lastWebhookEvent?.eventType || "—"}
                      </div>
                      <div>Attempts: {item.attempts}</div>
                      <div>
                        Sync:{" "}
                        {item.lastReconciliationAt
                          ? new Date(item.lastReconciliationAt).toLocaleString()
                          : "—"}
                      </div>
                    </td>
                    <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setAuditReason("");
                          setActionModal({ mode: "reconcile", item });
                        }}
                        className="btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        Reconcile
                      </button>
                      {canRefund && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuditReason("");
                            setRefundAmountMajor("");
                            setActionModal({ mode: "refund", item });
                          }}
                          className="btn-secondary px-2.5 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
                        >
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-xs">
          <span className="font-mono text-zinc-500">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!pagination.hasPrevPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary px-3 py-1 text-xs disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="btn-secondary px-3 py-1 text-xs disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {actionModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-action-title"
        >
          <div className="modal-panel max-w-md space-y-4 shadow-elevated">
            <div className="flex items-start justify-between gap-2 border-b border-zinc-100 pb-3">
              <div>
                <span className="pill-chip">
                  {actionModal.mode === "reconcile"
                    ? "Manual Reconciliation"
                    : "Audited Refund"}
                </span>
                <h3
                  id="payment-action-title"
                  className="mt-1.5 text-sm font-bold text-zinc-900"
                >
                  {actionModal.item.participantName} · ₹
                  {actionModal.item.expectedAmountMajor}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="text-xs text-zinc-400 hover:text-zinc-600 px-2 py-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmAction} className="space-y-3">
              {actionModal.mode === "refund" && (
                <div>
                  <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                    Refund Amount in ₹ (Leave blank for full remaining refund)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder={String(actionModal.item.expectedAmountMajor)}
                    value={refundAmountMajor}
                    onChange={(e) => setRefundAmountMajor(e.target.value)}
                    className="field-input text-xs font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                  Audit Reason (Required) *
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    actionModal.mode === "reconcile"
                      ? "e.g. Syncing missed Razorpay webhook"
                      : "e.g. Participant cancelled before cutoff"
                  }
                  value={auditReason}
                  onChange={(e) => setAuditReason(e.target.value)}
                  className="field-input text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-2">
                <button
                  type="button"
                  onClick={() => setActionModal(null)}
                  className="btn-secondary px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  {actionBusy
                    ? "Processing..."
                    : actionModal.mode === "reconcile"
                      ? "Run Reconciliation"
                      : "Issue Refund"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
export default AdminReconciliationPanel;
