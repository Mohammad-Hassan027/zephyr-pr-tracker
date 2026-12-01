"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useQuery } from "@tanstack/react-query";
import Header from "@/components/Header";
import RegistrationTimeline, {
  buildFallbackHistory,
  hasCorrectionHistory,
} from "@/components/RegistrationTimeline";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { Download, ChevronLeft, ChevronRight, Eye } from "@/lib/icons";
import StatusIcon from "@/components/icons/StatusIcon";
import { downloadExport } from "@/lib/api/export";
import type { HistoryItem } from "@/lib/api/types";

type AuditRegistration = {
  _id: string;
  regNo: string | null;
  studentName: string;
  studentEmail?: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  utr?: string;
  referralCode?: string | null;
  paymentScreenshot?: string;
  event: {
    name: string;
    slug?: string;
    venue?: string;
    fee?: number;
  };
  status: "approved" | "rejected";
  reviewedBy: string | null;
  rejectionReason: string | null;
  correctionNote?: string | null;
  lastCorrectionRequestedAt?: string | null;
  resubmittedAt?: string | null;
  history?: HistoryItem[];
  createdAt?: string;
  updatedAt: string;
};

type Pagination = {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
};

type AuditResponse = {
  items: AuditRegistration[];
  pagination: Pagination | null;
};

const PAGE_LIMIT = 20;

export default function AuditPage() {
  const [statusFilter, setStatusFilter] = useState<"all" | "approved" | "rejected">("all");
  const [reviewerFilter, setReviewerFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<AuditRegistration | null>(null);
  const [exporting, setExporting] = useState(false);

  const debouncedReviewerFilter = useDebouncedValue(reviewerFilter, 300);
  const [page, setPage] = useState(1);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [statusFilter, debouncedReviewerFilter, fromDate, toDate]);

  // Keyboard accessibility: Escape to close detail modal
  useEffect(() => {
    if (!selectedRecord) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedRecord(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedRecord]);

  const {
    data,
    isLoading,
    isFetching,
    error: queryError,
  } = useQuery<AuditResponse>({
    queryKey: [
      "admin-audit",
      {
        page,
        statusFilter,
        reviewer: debouncedReviewerFilter.trim(),
        fromDate,
        toDate,
      },
    ],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(PAGE_LIMIT));
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (debouncedReviewerFilter.trim()) {
        params.set("reviewer", debouncedReviewerFilter.trim());
      }
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(
        `/api/admin/registrations/audit?${params.toString()}`,
        { cache: "no-store", signal },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to load audit trail");
      }
      const json = await res.json();
      return {
        items: Array.isArray(json.items) ? json.items : Array.isArray(json) ? json : [],
        pagination: json.pagination ?? null,
      };
    },
  });

  const registrations = data?.items ?? [];
  const pagination = data?.pagination ?? null;
  const loading = isLoading || isFetching;
  const error = queryError instanceof Error ? queryError.message : "";

  function handlePageChange(newPage: number) {
    if (!pagination) return;
    if (newPage < 1 || newPage > pagination.totalPages) return;
    setPage(newPage);
  }

  // Extract unique reviewer codes seen in current page for datalist
  const reviewerOptions = useMemo(() => {
    const set = new Set<string>();
    registrations.forEach((r) => {
      if (r.reviewedBy) set.add(r.reviewedBy);
    });
    return Array.from(set).sort();
  }, [registrations]);

  // Streaming CSV Export Handler
  async function handleExportCsv() {
    setExporting(true);
    try {
      await downloadExport(
        {
          type: "all",
          status: statusFilter !== "all" ? statusFilter : undefined,
          code: debouncedReviewerFilter.trim() || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          dateField: "updatedAt",
        },
        "admin",
      );
    } catch (err: any) {
      alert(err.message || "Failed to generate CSV export");
    } finally {
      setExporting(false);
    }
  }

  const hasActiveFilters = Boolean(
    statusFilter !== "all" || reviewerFilter || fromDate || toDate,
  );

  const selectedTimelineHistory = useMemo(() => {
    if (!selectedRecord) return [];
    if (Array.isArray(selectedRecord.history) && selectedRecord.history.length > 0) {
      return selectedRecord.history;
    }
    return buildFallbackHistory(selectedRecord);
  }, [selectedRecord]);

  return (
    <>
      <Header showNav />
      <main className="page-shell space-y-6">
        <section className="surface-card p-5 sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <span className="pill-chip">Historical Ledger</span>
              <h1 className="page-title mt-2">Registration Audit Trail</h1>
              <p className="page-subtitle">
                Inspect historical verification decisions, reviewer notes, payment proofs, and export audit datasets.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting || loading}
              className="btn-primary w-full shrink-0 px-3.5 py-2 text-xs sm:w-auto"
            >
              <Download size={14} className="shrink-0" aria-hidden="true" />
              <span>{exporting ? "Generating CSV..." : "Export CSV"}</span>
            </button>
          </div>
        </section>

        {/* Filters */}
        <section className="surface-card p-4 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-100 pb-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
              {pagination ? `${pagination.total} Logged Registrations` : "Audit Records"}
            </h2>

            {hasActiveFilters && (
              <button
                onClick={() => {
                  setStatusFilter("all");
                  setReviewerFilter("");
                  setFromDate("");
                  setToDate("");
                }}
                className="min-h-8 self-start text-xs font-medium text-brand-600 hover:underline focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "all" | "approved" | "rejected")
                }
                className="field-input text-xs"
              >
                <option value="all">All Records</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                Reviewer Code
              </label>
              <input
                type="text"
                placeholder="Filter code (e.g. AMAN12)"
                value={reviewerFilter}
                onChange={(e) => setReviewerFilter(e.target.value)}
                className="field-input text-xs font-mono uppercase"
                list="reviewer-list"
              />
              <datalist id="reviewer-list">
                {reviewerOptions.map((code) => (
                  <option key={code} value={code} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="field-input text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="field-input text-xs font-mono"
              />
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="mt-5 rounded-lg border border-zinc-200">
              <div className="flex flex-col items-center gap-2 p-8 sm:p-10">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
                <p className="text-xs text-zinc-400 font-mono">Loading audit logs…</p>
              </div>
            </div>
          ) : registrations.length === 0 ? (
            <div className="mt-5 rounded-lg border border-zinc-200 p-8 text-center text-xs text-zinc-400 font-mono">
              No matching entries found for current filter criteria.
            </div>
          ) : (
            <>
              <div className="mt-5 space-y-3 md:hidden">
                {registrations.map((item) => {
                  const hadCorrection =
                    hasCorrectionHistory(item.history) || Boolean(item.resubmittedAt);

                  return (
                    <button
                      key={item._id}
                      type="button"
                      onClick={() => setSelectedRecord(item)}
                      className="surface-card block w-full p-4 text-left transition hover:border-zinc-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      aria-label={`View audit details for ${item.studentName}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="break-words font-sans text-sm font-semibold text-zinc-900">
                              {item.studentName}
                            </p>
                            {hadCorrection && (
                              <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800">
                                Correction cycle
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 break-words text-xs font-medium text-zinc-700">
                            {item.event?.name || "—"}
                          </p>
                          <p className="mt-1 break-words font-mono text-[11px] text-zinc-400">
                            {item.college || item.studentEmail || "No institution recorded"}
                          </p>
                        </div>
                        <StatusIcon status={item.status} size={12} />
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-2">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                            Reg No
                          </span>
                          <span className="mt-0.5 block break-all font-mono font-bold text-zinc-900">
                            {item.regNo || "—"}
                          </span>
                        </div>
                        <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-2">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                            Amount
                          </span>
                          <span className="mt-0.5 block font-mono font-bold text-zinc-900">
                            ₹{item.amount ?? 0}
                          </span>
                        </div>
                        <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-2">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                            Reviewer
                          </span>
                          <span className="mt-0.5 block break-all font-mono font-semibold text-zinc-700">
                            {item.reviewedBy || "—"}
                          </span>
                        </div>
                        <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-2">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                            Reviewed
                          </span>
                          <span className="mt-0.5 block font-mono text-zinc-700">
                            {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : "—"}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className="scroll-container mt-5 hidden md:block"
                tabIndex={0}
                aria-label="Audit records table. Scroll horizontally if needed."
              >
                <table className="w-full min-w-[860px] text-left text-xs text-zinc-600">
                  <thead className="border-b border-zinc-200 bg-zinc-50/80 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="px-3.5 py-2.5">Reg No</th>
                      <th className="px-3.5 py-2.5">Student</th>
                      <th className="px-3.5 py-2.5">Event</th>
                      <th className="px-3.5 py-2.5">Amount</th>
                      <th className="px-3.5 py-2.5">Status</th>
                      <th className="px-3.5 py-2.5">Reviewer</th>
                      <th className="px-3.5 py-2.5">Reviewed Date</th>
                      <th className="px-3.5 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {registrations.map((item) => {
                      const hadCorrection =
                        hasCorrectionHistory(item.history) || Boolean(item.resubmittedAt);

                      return (
                        <tr
                          key={item._id}
                          onClick={() => setSelectedRecord(item)}
                          className="cursor-pointer transition hover:bg-zinc-50/80"
                        >
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-bold text-zinc-900">
                            {item.regNo || "—"}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-medium text-zinc-900 font-sans">{item.studentName}</p>
                              {hadCorrection && (
                                <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800">
                                  Corrected
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-400 font-mono">{item.college || item.studentEmail}</p>
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-zinc-800">{item.event?.name || "—"}</td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-bold text-zinc-900">
                            ₹{item.amount ?? 0}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            <StatusIcon status={item.status} size={12} />
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-zinc-700">
                            {item.reviewedBy ? (
                              <span className="bg-zinc-100 border border-zinc-200/80 rounded px-1.5 py-0.5">
                                {item.reviewedBy}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-zinc-500">
                            {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-medium text-brand-600 hover:underline">
                            <span className="inline-flex items-center justify-end gap-1">
                              <span>View</span>
                              <Eye size={12} className="shrink-0" aria-hidden="true" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination Controls */}
          {!loading && pagination && pagination.totalPages > 1 && (
            <div className="mt-4 flex flex-col gap-3 border-t border-zinc-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-mono text-zinc-400">
                Page <span className="font-bold text-zinc-900">{pagination.page}</span> of{" "}
                <span className="font-bold text-zinc-900">{pagination.totalPages}</span>
              </p>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <button
                  onClick={() => handlePageChange(page - 1)}
                  disabled={!pagination.hasPrevPage}
                  className="btn-secondary px-3 py-2 text-xs disabled:opacity-40"
                >
                  <ChevronLeft size={14} className="shrink-0" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  onClick={() => handlePageChange(page + 1)}
                  disabled={!pagination.hasNextPage}
                  className="btn-secondary px-3 py-2 text-xs disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight size={14} className="shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Drill-down Detail Modal */}
        {selectedRecord && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="audit-detail-title">
            <div className="modal-panel max-w-2xl space-y-4 shadow-elevated">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 id="audit-detail-title" className="min-w-0 break-words font-sans text-base font-bold text-zinc-900">
                      {selectedRecord.studentName}
                    </h3>
                    <span
                      className={
                        selectedRecord.status === "approved"
                          ? "badge-approved"
                          : "badge-rejected"
                      }
                    >
                      {selectedRecord.status === "approved" ? "Approved" : "Rejected"}
                    </span>
                  </div>
                  {selectedRecord.regNo && (
                    <p className="font-mono text-xs text-brand-700 font-semibold mt-0.5">
                      Reg No: {selectedRecord.regNo}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  aria-label="Close audit detail dialog"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <div className="space-y-2.5">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">Event</span>
                    <p className="font-medium text-zinc-900 font-sans mt-0.5">{selectedRecord.event?.name}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">Email</span>
                    <p className="break-all text-zinc-700 font-mono mt-0.5">{selectedRecord.studentEmail || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">Phone</span>
                    <p className="break-all text-zinc-700 font-mono mt-0.5">{selectedRecord.studentPhone || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">College</span>
                    <p className="break-words text-zinc-700 mt-0.5">{selectedRecord.college || "—"}</p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">Amount Paid</span>
                    <p className="font-mono font-bold text-zinc-900 mt-0.5">₹{selectedRecord.amount ?? 0}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">UTR / Ref Number</span>
                    <p className="break-all font-mono text-zinc-700 mt-0.5">{selectedRecord.utr || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">Referral Code</span>
                    <p className="break-all font-mono text-zinc-700 mt-0.5">{selectedRecord.referralCode || "Direct (None)"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-zinc-400">Reviewed By</span>
                    <p className="break-all font-mono text-zinc-700 mt-0.5">{selectedRecord.reviewedBy || "—"}</p>
                  </div>
                </div>
              </div>

              {selectedRecord.correctionNote && (
                <div className="break-words rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
                  <span className="font-bold uppercase tracking-wider text-[10px]">Last Correction Note:</span>{" "}
                  {selectedRecord.correctionNote}
                </div>
              )}

              {selectedRecord.rejectionReason && (
                <div className="break-words rounded-lg border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800">
                  <span className="font-bold uppercase tracking-wider text-[10px]">Rejection Reason:</span>{" "}
                  {selectedRecord.rejectionReason}
                </div>
              )}

              {selectedTimelineHistory.length > 0 && (
                <RegistrationTimeline
                  history={selectedTimelineHistory}
                  title="Lifecycle & Correction Timeline"
                />
              )}

              {selectedRecord.paymentScreenshot && (
                <div>
                  <span className="block text-[10px] font-mono uppercase text-zinc-400 mb-1.5">
                    Payment Verification Screenshot
                  </span>
                  <div className="relative h-52 w-full overflow-hidden rounded-lg border border-zinc-200 bg-zinc-900 sm:h-64">
                    <Image
                      src={selectedRecord.paymentScreenshot}
                      alt="Payment screenshot"
                      fill
                      sizes="(max-width: 672px) 100vw, 672px"
                      className="object-contain"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end border-t border-zinc-100 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="btn-secondary w-full px-4 py-2 text-xs min-[400px]:w-auto"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
