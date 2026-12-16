"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, RefreshCw, Mail } from "@/lib/icons";
import { AdminModalFrame } from "./modals/AdminModalFrame";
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
  { value: "processing", label: "Processing" },
  { value: "sent", label: "Delivered (Sent)" },
  { value: "all", label: "All Notifications" },
] as const;

const PAGE_SIZE = 15;

function statusBadgeClass(status: string): string {
  if (status === "sent") return "bg-emerald-100 text-emerald-800";
  if (status === "dead_letter") return "bg-rose-100 text-rose-800";
  if (status === "failed") return "bg-amber-100 text-amber-800";
  if (status === "processing") return "bg-sky-100 text-sky-800";
  return "bg-zinc-100 text-zinc-700";
}

function formatDate(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

export function NotificationOutboxPanel() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>("attention");
  const [page, setPage] = useState(1);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryTarget, setRetryTarget] = useState<NotificationOutboxItem | null>(null);
  const [detailsItem, setDetailsItem] = useState<NotificationOutboxItem | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["admin-notification-outbox", statusFilter, page, PAGE_SIZE],
    queryFn: () =>
      getAdminNotificationOutbox({
        status: statusFilter,
        page,
        limit: PAGE_SIZE,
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
  const pagination = data?.pagination;

  function handleFilterChange(next: string) {
    setStatusFilter(next);
    setPage(1);
  }

  async function confirmRetry() {
    if (!retryTarget) return;
    const item = retryTarget;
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
      setRetryTarget(null);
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
            {data?.worker && (
              <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-500">
                {data.worker.polling ? "polling" : "idle"}
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-sm font-semibold uppercase tracking-wider text-zinc-900">
            Notification Delivery Outbox
          </h2>
          <p className="text-xs text-zinc-500">
            Monitor queued, retrying, and dead-letter notifications. Message bodies and secrets are never shown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => handleFilterChange(e.target.value)}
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

      <div className="grid grid-cols-2 gap-2.5 font-mono text-xs sm:grid-cols-5">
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
        <div className="col-span-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5 sm:col-span-1">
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

      {isError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {error instanceof Error ? error.message : "Failed to load notification outbox."}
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
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  <th className="py-2 pr-3">Event Type</th>
                  <th className="py-2 pr-3">Recipient</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Attempts</th>
                  <th className="py-2 pr-3">Last Error</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {items.map((item) => {
                  const canRetry = item.status === "dead_letter" || item.status === "failed";
                  return (
                    <tr key={item.id} className="align-top hover:bg-zinc-50/70">
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-semibold text-zinc-900">{item.eventType}</div>
                        <div className="font-mono text-[10px] text-zinc-400">
                          {item.entityType}:{item.entityId}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-600">
                        {item.recipientMasked.join(", ") || ""}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusBadgeClass(item.status)}`}>
                          {item.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-600">
                        {item.attempts} / {item.maxAttempts}
                      </td>
                      <td className="max-w-xs py-2.5 pr-3 text-[11px] text-rose-700">
                        <span className="line-clamp-2">{item.lastErrorSafe || ""}</span>
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailsItem(item)}
                            className="btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            Details
                          </button>
                          {canRetry && (
                            <button
                              type="button"
                              disabled={retryingId === item.id}
                              onClick={() => setRetryTarget(item)}
                              className="btn-secondary px-2.5 py-1 text-[11px]"
                            >
                              {retryingId === item.id ? "Retrying" : "Retry"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-2.5 md:hidden">
            {items.map((item) => {
              const canRetry = item.status === "dead_letter" || item.status === "failed";
              return (
                <article key={item.id} className="rounded-lg border border-zinc-200 bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-zinc-900">{item.eventType}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-400 break-all">
                        {item.entityType}:{item.entityId}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusBadgeClass(item.status)}`}>
                      {item.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-zinc-400">Recipient</dt>
                      <dd className="font-mono text-zinc-700 break-all">{item.recipientMasked.join(", ") || ""}</dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-zinc-400">Attempts</dt>
                      <dd className="font-mono text-zinc-700">{item.attempts} / {item.maxAttempts}</dd>
                    </div>
                  </dl>
                  {item.lastErrorSafe && (
                    <p className="mt-2 line-clamp-2 text-[11px] text-rose-700">{item.lastErrorSafe}</p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => setDetailsItem(item)} className="btn-secondary flex-1 px-2.5 py-1.5 text-[11px]">
                      Details
                    </button>
                    {canRetry && (
                      <button
                        type="button"
                        disabled={retryingId === item.id}
                        onClick={() => setRetryTarget(item)}
                        className="btn-secondary flex-1 px-2.5 py-1.5 text-[11px]"
                      >
                        {retryingId === item.id ? "Retrying" : "Retry"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-xs">
          <span className="font-mono text-zinc-500">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!pagination.hasPrevPage || isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary px-3 py-1 text-xs disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage || isFetching}
              onClick={() => setPage((p) => p + 1)}
              className="btn-secondary px-3 py-1 text-xs disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Details modal (safe fields only) */}
      <AdminModalFrame
        isOpen={Boolean(detailsItem)}
        onClose={() => setDetailsItem(null)}
        titleId="notification-outbox-details-title"
        title="Notification Details"
        badge="Outbox Record"
        icon={<Mail size={14} className="text-zinc-500" aria-hidden="true" />}
        maxWidthClass="max-w-lg"
      >
        {detailsItem && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Event Type</div>
                <div className="mt-0.5 font-mono font-semibold text-zinc-900">{detailsItem.eventType}</div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Status</div>
                <div className="mt-0.5">
                  <span className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusBadgeClass(detailsItem.status)}`}>
                    {detailsItem.status.replace(/_/g, " ")}
                  </span>
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Entity</div>
                <div className="mt-0.5 font-mono text-zinc-700 break-all">{detailsItem.entityType}:{detailsItem.entityId}</div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Attempts</div>
                <div className="mt-0.5 font-mono text-zinc-700">{detailsItem.attempts} / {detailsItem.maxAttempts}</div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Recipients</div>
                <div className="mt-0.5 font-mono text-zinc-700 break-all">{detailsItem.recipientMasked.join(", ") || ""}</div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Provider</div>
                <div className="mt-0.5 font-mono text-zinc-700">{detailsItem.providerName || ""}</div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Next Attempt</div>
                <div className="mt-0.5 text-zinc-700">{formatDate(detailsItem.nextAttemptAt)}</div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Sent At</div>
                <div className="mt-0.5 text-zinc-700">{formatDate(detailsItem.sentAt)}</div>
              </div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase text-zinc-400">Last Error (sanitized)</div>
              <div className="mt-1 rounded border border-zinc-200 bg-zinc-50 p-2 font-mono text-[11px] text-zinc-700 break-words">
                {detailsItem.lastErrorSafe || ""}
              </div>
            </div>

            {detailsItem.providerMessageId && (
              <div>
                <div className="font-mono text-[10px] uppercase text-zinc-400">Provider Message ID</div>
                <div className="mt-1 font-mono text-[11px] text-zinc-600 break-all">{detailsItem.providerMessageId}</div>
              </div>
            )}

            <div>
              <div className="font-mono text-[10px] uppercase text-zinc-400">Audit Trail (safe)</div>
              {detailsItem.auditHistory.length === 0 ? (
                <p className="mt-1 text-zinc-500">No audit entries.</p>
              ) : (
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded border border-zinc-200 bg-zinc-50 p-2">
                  {detailsItem.auditHistory.map((entry, idx) => (
                    <li key={`${entry.timestamp || "t"}-${idx}`} className="text-[11px] text-zinc-700">
                      <span className="font-mono text-zinc-500">{formatDate(entry.timestamp)}</span>
                      {"  "}
                      <span className="font-semibold">{entry.action}</span>
                      {entry.fromStatus || entry.toStatus ? (
                        <span className="text-zinc-500"> ({entry.fromStatus || "?"} ? {entry.toStatus})</span>
                      ) : null}
                      {entry.performedBy ? <span className="text-zinc-500"> by {entry.performedBy}</span> : null}
                      {entry.note ? <span className="text-zinc-600">: {entry.note}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className="text-[10px] text-zinc-400">
              Sensitive fields (email body, tokens, raw recipient addresses) are intentionally not exposed.
            </p>
          </div>
        )}
      </AdminModalFrame>

      {/* Retry confirmation modal */}
      <AdminModalFrame
        isOpen={Boolean(retryTarget)}
        onClose={() => (retryingId ? null : setRetryTarget(null))}
        titleId="notification-retry-confirm-title"
        title="Retry Notification Delivery"
        badge="Manual Retry"
        icon={<AlertTriangle size={14} className="text-amber-600" aria-hidden="true" />}
        maxWidthClass="max-w-md"
      >
        {retryTarget && (
          <div className="space-y-3 text-xs">
            <p className="text-zinc-600">
              This will re-queue the notification for delivery using the existing outbox worker. It will not create a duplicate queue record.
            </p>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] text-zinc-700">
              <div><span className="text-zinc-400">Type:</span> {retryTarget.eventType}</div>
              <div><span className="text-zinc-400">Status:</span> {retryTarget.status}</div>
              <div><span className="text-zinc-400">Attempts:</span> {retryTarget.attempts}/{retryTarget.maxAttempts}</div>
            </div>
            <div className="flex justify-end gap-2 border-t border-zinc-100 pt-2">
              <button
                type="button"
                onClick={() => setRetryTarget(null)}
                disabled={Boolean(retryingId)}
                className="btn-secondary px-3 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmRetry}
                disabled={Boolean(retryingId)}
                className="btn-primary px-4 py-2 text-xs"
              >
                {retryingId ? "Retrying..." : "Confirm Retry"}
              </button>
            </div>
          </div>
        )}
      </AdminModalFrame>
    </section>
  );
}

export default NotificationOutboxPanel;
