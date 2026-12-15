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
import { Download, ChevronLeft, ChevronRight, Eye, Search } from "@/lib/icons";
import StatusIcon from "@/components/icons/StatusIcon";
import { downloadExport } from "@/lib/api/export";
import {
  buildAuditQueryParams,
  extractAuditChangeRows,
  getAuditActionBadgeConfig,
  getAuditActionFilterOptions,
} from "@/lib/audit-log";
import type {
  AuditEventItem,
  AuditLogResponse,
  EventItem,
  WorkflowStatus,
} from "@/lib/api/types";

const PAGE_LIMIT = 20;

const WORKFLOW_STATUS_OPTIONS: Array<{ value: "all" | WorkflowStatus; label: string }> = [
  { value: "all", label: "All Statuses" },
  { value: "pending", label: "Pending" },
  { value: "waitlisted", label: "Waitlisted" },
  { value: "needs_correction", label: "Needs Correction" },
  { value: "resubmitted", label: "Resubmitted" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];

export default function AuditPage() {
  const [actionFilter, setActionFilter] = useState("all");
  const [eventFilter, setEventFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | WorkflowStatus>("all");
  const [reviewerFilter, setReviewerFilter] = useState("");
  const [searchFilter, setSearchFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<AuditEventItem | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const debouncedReviewerFilter = useDebouncedValue(reviewerFilter, 300);
  const debouncedSearchFilter = useDebouncedValue(searchFilter, 300);
  const [page, setPage] = useState(1);

  const actionOptions = useMemo(() => getAuditActionFilterOptions(), []);
  const workflowActionOptions = useMemo(
    () => actionOptions.filter((opt) => opt.group === "workflow"),
    [actionOptions],
  );
  const paymentActionOptions = useMemo(
    () => actionOptions.filter((opt) => opt.group === "payment"),
    [actionOptions],
  );

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [
    actionFilter,
    eventFilter,
    statusFilter,
    debouncedReviewerFilter,
    debouncedSearchFilter,
    fromDate,
    toDate,
  ]);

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

  const { data: events = [] } = useQuery<EventItem[]>({
    queryKey: ["admin-events"],
    queryFn: ({ signal }) =>
      fetch("/api/admin/events", { signal }).then((r) => (r.ok ? r.json() : [])),
  });

  const {
    data,
    isLoading,
    isFetching,
    error: queryError,
  } = useQuery<AuditLogResponse>({
    queryKey: [
      "admin-audit",
      {
        page,
        actionFilter,
        eventFilter,
        statusFilter,
        reviewer: debouncedReviewerFilter.trim(),
        search: debouncedSearchFilter.trim(),
        fromDate,
        toDate,
      },
    ],
    queryFn: async ({ signal }) => {
      const params = buildAuditQueryParams({
        page,
        limit: PAGE_LIMIT,
        action: actionFilter,
        event: eventFilter,
        status: statusFilter,
        reviewer: debouncedReviewerFilter,
        search: debouncedSearchFilter,
        from: fromDate,
        to: toDate,
      });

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
        items: Array.isArray(json.items) ? json.items : [],
        pagination: json.pagination ?? null,
      };
    },
  });

  const auditEvents = data?.items ?? [];
  const pagination = data?.pagination ?? null;
  const loading = isLoading || isFetching;
  const error = queryError instanceof Error ? queryError.message : "";

  function handlePageChange(newPage: number) {
    if (!pagination) return;
    if (newPage < 1 || newPage > pagination.totalPages) return;
    setPage(newPage);
  }

  // Extract unique actor/reviewer codes seen in current page for datalist
  const actorOptions = useMemo(() => {
    const set = new Set<string>();
    auditEvents.forEach((item) => {
      if (item.actor) set.add(item.actor);
      if (item.reviewedBy) set.add(item.reviewedBy);
    });
    return Array.from(set).sort();
  }, [auditEvents]);

  async function handleExportCsv() {
    setExporting(true);
    setExportError("");
    try {
      await downloadExport(
        {
          type: "audit",
          action: actionFilter !== "all" ? actionFilter : undefined,
          event: eventFilter !== "all" ? eventFilter : undefined,
          status: statusFilter !== "all" ? statusFilter : undefined,
          reviewer: debouncedReviewerFilter.trim() || undefined,
          search: debouncedSearchFilter.trim() || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
        },
        "admin",
      );
    } catch (err: unknown) {
      setExportError(
        err instanceof Error ? err.message : "Failed to generate CSV export",
      );
    } finally {
      setExporting(false);
    }
  }

  const hasActiveFilters = Boolean(
    actionFilter !== "all" ||
      eventFilter !== "all" ||
      statusFilter !== "all" ||
      reviewerFilter ||
      searchFilter ||
      fromDate ||
      toDate,
  );

  const selectedTimelineHistory = useMemo(() => {
    if (!selectedRecord) return [];
    if (Array.isArray(selectedRecord.history) && selectedRecord.history.length > 0) {
      return selectedRecord.history;
    }
    return buildFallbackHistory({
      ...selectedRecord,
      createdAt: selectedRecord.createdAt ?? undefined,
      updatedAt: selectedRecord.updatedAt ?? undefined,
    });
  }, [selectedRecord]);

  const selectedChangeRows = useMemo(
    () => (selectedRecord ? extractAuditChangeRows(selectedRecord.changes) : []),
    [selectedRecord],
  );

  return (
    <>
      <Header showNav />
      <main className="page-shell space-y-6">
        <section className="surface-card p-5 sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <span className="pill-chip">Workflow Audit Ledger</span>
              <h1 className="page-title mt-2">Registration Audit Trail</h1>
              <p className="page-subtitle">
                Inspect every registration workflow event — submissions, waitlisting, promotions, correction cycles, duplicate resolutions, check-ins, and review decisions.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting || loading}
              className="btn-primary w-full shrink-0 px-3.5 py-2 text-xs sm:w-auto"
            >
              <Download size={14} className="shrink-0" aria-hidden="true" />
              <span>{exporting ? "Generating CSV..." : "Export Audit CSV"}</span>
            </button>
          </div>
          {exportError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700"
            >
              {exportError}
            </div>
          )}
        </section>

        {/* Filters */}
        <section className="surface-card p-4 sm:p-6">
          <div className="flex flex-col gap-4 border-b border-zinc-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
              {pagination
                ? `${pagination.total} Logged Audit Event${pagination.total === 1 ? "" : "s"}`
                : "Audit Events"}
            </h2>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setActionFilter("all");
                  setEventFilter("all");
                  setStatusFilter("all");
                  setReviewerFilter("");
                  setSearchFilter("");
                  setFromDate("");
                  setToDate("");
                }}
                className="min-h-8 self-start text-xs font-medium text-brand-600 hover:underline focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
                Action
              </label>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="field-input text-xs"
                aria-label="Filter by audit action"
              >
                <option value="all">All Actions</option>
                <optgroup label="Workflow & Check-In">
                  {workflowActionOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Payment Events">
                  {paymentActionOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
                Event
              </label>
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className="field-input text-xs"
                aria-label="Filter by event"
              >
                <option value="all">All Events</option>
                {events.map((ev) => (
                  <option key={ev._id || ev.slug} value={ev.slug}>
                    {ev.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
                Registration Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "all" | WorkflowStatus)
                }
                className="field-input text-xs"
                aria-label="Filter by registration status"
              >
                {WORKFLOW_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
                Actor / Reviewer
              </label>
              <input
                type="text"
                placeholder="e.g. AMAN12 or contributor"
                value={reviewerFilter}
                onChange={(e) => setReviewerFilter(e.target.value)}
                className="field-input font-mono text-xs"
                list="actor-list"
                aria-label="Filter by actor or reviewer"
              />
              <datalist id="actor-list">
                {actorOptions.map((code) => (
                  <option key={code} value={code} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
                Reg No / Participant
              </label>
              <div className="relative">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="REG-0001, name, email…"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="field-input pl-8 text-xs"
                  aria-label="Search registration number or participant"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
                  From
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="field-input px-2 font-mono text-xs"
                  aria-label="From date"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-zinc-400">
                  To
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="field-input px-2 font-mono text-xs"
                  aria-label="To date"
                />
              </div>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="mt-5 rounded-lg border border-zinc-200">
              <div className="flex flex-col items-center gap-2 p-8 sm:p-10">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
                <p className="font-mono text-xs text-zinc-400">Loading audit events…</p>
              </div>
            </div>
          ) : auditEvents.length === 0 ? (
            <div className="mt-5 rounded-lg border border-zinc-200 p-8 text-center font-mono text-xs text-zinc-400">
              No matching audit events found for current filter criteria.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="mt-5 space-y-3 md:hidden">
                {auditEvents.map((item) => {
                  const actionCfg = getAuditActionBadgeConfig(item.action);
                  const changeRows = extractAuditChangeRows(item.changes);
                  const hadCorrection =
                    hasCorrectionHistory(item.history) ||
                    item.action === "requested_correction" ||
                    item.action === "resubmitted";

                  return (
                    <button
                      key={item.auditEventId}
                      type="button"
                      onClick={() => setSelectedRecord(item)}
                      className="surface-card block w-full p-4 text-left transition hover:border-zinc-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      aria-label={`View audit event ${actionCfg.label} for ${item.studentName}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={actionCfg.badgeClass}>{actionCfg.label}</span>
                          {changeRows.length > 0 && (
                            <span className="rounded border border-brand-200 bg-brand-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-brand-700">
                              {changeRows.length} change{changeRows.length === 1 ? "" : "s"}
                            </span>
                          )}
                          {hadCorrection && (
                            <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800">
                              Correction cycle
                            </span>
                          )}
                        </div>
                        <StatusIcon status={item.registrationStatus} size={12} />
                      </div>

                      <div className="mt-2 min-w-0">
                        <p className="break-words font-sans text-sm font-semibold text-zinc-900">
                          {item.studentName}
                        </p>
                        <p className="mt-0.5 break-words text-xs font-medium text-zinc-700">
                          {item.event?.name || "—"}
                        </p>
                        {item.note && (
                          <p className="mt-1 line-clamp-2 text-xs text-zinc-500">
                            {item.note}
                          </p>
                        )}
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
                            Actor
                          </span>
                          <span className="mt-0.5 block break-all font-mono font-semibold text-zinc-700">
                            {item.actor || "—"}
                          </span>
                        </div>
                        <div className="col-span-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-2">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                            Timestamp
                          </span>
                          <span className="mt-0.5 block font-mono text-zinc-700">
                            {item.timestamp
                              ? new Date(item.timestamp).toLocaleString()
                              : "—"}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div
                className="scroll-container mt-5 hidden md:block"
                tabIndex={0}
                aria-label="Audit events table. Scroll horizontally if needed."
              >
                <table className="w-full min-w-[980px] text-left text-xs text-zinc-600">
                  <thead className="border-b border-zinc-200 bg-zinc-50/80 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="px-3.5 py-2.5">Timestamp</th>
                      <th className="px-3.5 py-2.5">Action</th>
                      <th className="px-3.5 py-2.5">Reg No</th>
                      <th className="px-3.5 py-2.5">Participant</th>
                      <th className="px-3.5 py-2.5">Event</th>
                      <th className="px-3.5 py-2.5">Reg Status</th>
                      <th className="px-3.5 py-2.5">Actor</th>
                      <th className="px-3.5 py-2.5">Note / Changes</th>
                      <th className="px-3.5 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {auditEvents.map((item) => {
                      const actionCfg = getAuditActionBadgeConfig(item.action);
                      const changeRows = extractAuditChangeRows(item.changes);

                      return (
                        <tr
                          key={item.auditEventId}
                          onClick={() => setSelectedRecord(item)}
                          className="cursor-pointer transition hover:bg-zinc-50/80"
                        >
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-zinc-500">
                            {item.timestamp
                              ? new Date(item.timestamp).toLocaleString()
                              : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            <span className={actionCfg.badgeClass}>{actionCfg.label}</span>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-bold text-zinc-900">
                            {item.regNo || "—"}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <p className="font-sans font-medium text-zinc-900">
                              {item.studentName}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-400">
                              {item.college || item.studentEmail || "—"}
                            </p>
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-zinc-800">
                            {item.event?.name || "—"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            <StatusIcon status={item.registrationStatus} size={12} />
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-zinc-700">
                            {item.actor ? (
                              <span className="rounded border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.5">
                                {item.actor}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="max-w-xs px-3.5 py-2.5">
                            {item.note && (
                              <p className="line-clamp-1 text-zinc-600" title={item.note}>
                                {item.note}
                              </p>
                            )}
                            {changeRows.length > 0 && (
                              <span className="mt-0.5 inline-block rounded border border-brand-200 bg-brand-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-brand-700">
                                {changeRows.length} field change{changeRows.length === 1 ? "" : "s"}
                              </span>
                            )}
                            {!item.note && changeRows.length === 0 && (
                              <span className="text-zinc-400">—</span>
                            )}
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
              <p className="font-mono text-xs text-zinc-400">
                Page <span className="font-bold text-zinc-900">{pagination.page}</span> of{" "}
                <span className="font-bold text-zinc-900">{pagination.totalPages}</span>
              </p>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <button
                  type="button"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={!pagination.hasPrevPage}
                  className="btn-secondary px-3 py-2 text-xs disabled:opacity-40"
                >
                  <ChevronLeft size={14} className="shrink-0" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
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
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-detail-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedRecord(null);
            }}
          >
            <div className="modal-panel max-w-2xl space-y-4 shadow-elevated">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      id="audit-detail-title"
                      className="min-w-0 break-words font-sans text-base font-bold text-zinc-900"
                    >
                      {selectedRecord.studentName}
                    </h3>
                    <span className={getAuditActionBadgeConfig(selectedRecord.action).badgeClass}>
                      {getAuditActionBadgeConfig(selectedRecord.action).label}
                    </span>
                    <StatusIcon status={selectedRecord.registrationStatus} size={12} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-zinc-500">
                    {selectedRecord.regNo && (
                      <span className="font-semibold text-brand-700">
                        Reg No: {selectedRecord.regNo}
                      </span>
                    )}
                    <span>ID: {selectedRecord.registrationId}</span>
                    {selectedRecord.timestamp && (
                      <span>{new Date(selectedRecord.timestamp).toLocaleString()}</span>
                    )}
                  </div>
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

              {/* Selected Audit Event Highlight */}
              <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-zinc-500">
                    Actor:{" "}
                    <strong className="text-zinc-900">
                      {selectedRecord.actor || "—"}
                    </strong>
                  </span>
                  <span className="text-zinc-500">
                    Entry Status:{" "}
                    <strong className="uppercase text-zinc-900">
                      {selectedRecord.entryStatus || selectedRecord.registrationStatus}
                    </strong>
                  </span>
                </div>
                {selectedRecord.note && (
                  <p className="break-words rounded border border-zinc-200 bg-white p-2 text-xs text-zinc-800">
                    {selectedRecord.note}
                  </p>
                )}
              </div>

              {/* Before / After Changes */}
              {selectedChangeRows.length > 0 && (
                <div className="space-y-2 rounded-lg border border-brand-200/80 bg-brand-50/40 p-3 text-xs">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-brand-800">
                    Before / After Field Changes
                  </div>
                  <div className="overflow-x-auto rounded border border-brand-200/60 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-zinc-100 bg-zinc-50 font-mono text-[10px] uppercase text-zinc-400">
                        <tr>
                          <th className="px-2.5 py-1.5">Field</th>
                          <th className="px-2.5 py-1.5">Before</th>
                          <th className="px-2.5 py-1.5">After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 font-mono text-[11px]">
                        {selectedChangeRows.map((row) => (
                          <tr key={row.field}>
                            <td className="px-2.5 py-1.5 font-semibold text-zinc-800">
                              {row.label}
                            </td>
                            <td className="break-all px-2.5 py-1.5 text-zinc-500">
                              {row.from}
                            </td>
                            <td className="break-all px-2.5 py-1.5 font-medium text-emerald-700">
                              {row.to}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div className="space-y-2.5">
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">Event</span>
                    <p className="mt-0.5 font-sans font-medium text-zinc-900">
                      {selectedRecord.event?.name || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">Email</span>
                    <p className="mt-0.5 break-all font-mono text-zinc-700">
                      {selectedRecord.studentEmail || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">Phone</span>
                    <p className="mt-0.5 break-all font-mono text-zinc-700">
                      {selectedRecord.studentPhone || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">College</span>
                    <p className="mt-0.5 break-words text-zinc-700">
                      {selectedRecord.college || "—"}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">
                      Amount Paid
                    </span>
                    <p className="mt-0.5 font-mono font-bold text-zinc-900">
                      ₹{selectedRecord.amount ?? 0}
                    </p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">
                      UTR / Ref Number
                    </span>
                    <p className="mt-0.5 break-all font-mono text-zinc-700">
                      {selectedRecord.utr || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">
                      Referral Code
                    </span>
                    <p className="mt-0.5 break-all font-mono text-zinc-700">
                      {selectedRecord.referralCode || "Direct (None)"}
                    </p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-zinc-400">
                      Reviewed By / Check-In
                    </span>
                    <p className="mt-0.5 break-all font-mono text-zinc-700">
                      {selectedRecord.reviewedBy || "—"}
                      {selectedRecord.attendanceStatus === "present" &&
                        ` · Checked in (${selectedRecord.checkInSource || "gate"})`}
                    </p>
                  </div>
                </div>
              </div>

              {selectedRecord.correctionNote && (
                <div className="break-words rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
                  <span className="text-[10px] font-bold uppercase tracking-wider">
                    Last Correction Note:
                  </span>{" "}
                  {selectedRecord.correctionNote}
                </div>
              )}

              {selectedRecord.rejectionReason && (
                <div className="break-words rounded-lg border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800">
                  <span className="text-[10px] font-bold uppercase tracking-wider">
                    Rejection Reason:
                  </span>{" "}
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
                  <span className="mb-1.5 block font-mono text-[10px] uppercase text-zinc-400">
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
