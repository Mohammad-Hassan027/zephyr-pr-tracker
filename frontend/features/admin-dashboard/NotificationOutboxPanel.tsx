"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, RefreshCw } from "@/lib/icons";
import {
  getAdminNotificationOutbox,
  retryAdminNotificationOutboxItem,
} from "@/lib/api/notifications";
import type { NotificationOutboxItem } from "@/lib/api/types";

const OUTBOX_STATUS_FILTERS = [
  { value: "attention", label: "Pending, Failed & Dead Letter" },
  { value: "dead_letter", label: "Dead Letter Only" },
  { value: "failed", label: "Retrying (Failed)" },
  { value: "pending", label: "Pending" },
  { value: "sent", label: "Delivered (Sent)" },
  { value: "all", label: "All Notifications" },
];

export function NotificationOutboxPanel() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("attention");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin-notification-outbox", statusFilter],
    queryFn: () =>
      getAdminNotificationOutbox({
        status: statusFilter,
        page: 1,
        limit: 15,
      }),
  });

  const counts = data?.counts ?? {
    pending: 0,
    processing: 0,
    sent: 0,
    failed: 0,
    dead_letter: 0,
  };
  const items = data?.items ?? [];

  async function handleRetry(item: NotificationOutboxItem) {
    setRetryingId(item.id);
    setFeedback(null);
    try {
      const res = await retryAdminNotificationOutboxItem(
        item.id,
        "Manual retry from admin dashboard",
      );
      setFeedback({
        type: "success",
        text: res.message || `Re-queued ${item.eventType} notification.`,
      });
      await queryClient.invalidateQueries({
        queryKey: ["admin-notification-outbox"],
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to retry notification.",
      });
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <section className="surface-card space-y-4 p-5 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-zinc-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill-chip">Email Outbox Health</span>
            {data?.worker && (
              <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-600">
                {data.worker.driver} worker
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-sm font-semibold uppercase tracking-wider text-zinc-900">
            Notification Delivery Outbox
          </h2>
          <p className="text-xs text-zinc-500">
            Monitor queued, retrying, and dead-letter emails without exposing participant message bodies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="field-input w-auto py-1.5 text-xs"
            aria-label="Filter notification outbox by status"
          >
            {OUTBOX_STATUS_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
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

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 font-mono text-xs">
        <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-2.5">
          <div className="text-[10px] uppercase text-zinc-400">Pending</div>
          <div className="mt-0.5 text-base font-bold text-zinc-900">{counts.pending}</div>
        </div>
        <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5">
          <div className="text-[10px] uppercase text-sky-700">Processing</div>
          <div className="mt-0.5 text-base font-bold text-sky-900">{counts.processing}</div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5">
          <div className="text-[10px] uppercase text-amber-700">Failed (Retry)</div>
          <div className="mt-0.5 text-base font-bold text-amber-900">{counts.failed}</div>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2.5">
          <div className="text-[10px] uppercase text-rose-700">Dead Letter</div>
          <div className="mt-0.5 text-base font-bold text-rose-900">{counts.dead_letter}</div>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
          <div className="text-[10px] uppercase text-emerald-700">Sent</div>
          <div className="mt-0.5 text-base font-bold text-emerald-900">{counts.sent}</div>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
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
        <div className="py-6 text-center font-mono text-xs text-zinc-400">
          Loading notification outbox...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/70 p-5 text-center text-xs text-zinc-500">
          No notification outbox records match the selected filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                <th className="py-2 pr-3">Event Type</th>
                <th className="py-2 pr-3">Recipient</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Attempts</th>
                <th className="py-2 pr-3">Error Summary</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {items.map((item) => {
                const canRetry =
                  item.status === "dead_letter" || item.status === "failed";
                return (
                  <tr key={item.id} className="align-top hover:bg-zinc-50/70">
                    <td className="py-2.5 pr-3">
                      <div className="font-mono font-semibold text-zinc-900">
                        {item.eventType}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400">
                        {item.entityType}:{item.entityId}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-600">
                      {item.recipientMasked.join(", ") || "—"}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          item.status === "sent"
                            ? "bg-emerald-100 text-emerald-800"
                            : item.status === "dead_letter"
                              ? "bg-rose-100 text-rose-800"
                              : item.status === "failed"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        {item.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-600">
                      {item.attempts} / {item.maxAttempts}
                    </td>
                    <td className="max-w-xs py-2.5 pr-3 text-[11px] text-rose-700">
                      {item.lastErrorSafe || "—"}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {canRetry ? (
                        <button
                          type="button"
                          disabled={retryingId === item.id}
                          onClick={() => handleRetry(item)}
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          {retryingId === item.id ? "Retrying…" : "Retry"}
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] text-zinc-400">
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default NotificationOutboxPanel;
