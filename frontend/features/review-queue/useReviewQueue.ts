"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getEvents } from "@/lib/api/events";
import {
  approveRegistration,
  bulkApproveRegistrations,
  bulkRejectRegistrations,
  getPendingQueue,
  promoteWaitlistedRegistration,
  rejectRegistration,
  requestCorrection,
} from "@/lib/api/review-queue";
import { resolveDuplicate } from "@/lib/api/registrations";
import type { EventItem, PendingRegistration } from "@/lib/api/types";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import type { ReviewModalState } from "./review-queue.types";

const PAGE_LIMIT = 20;

export function useReviewQueue(code?: string) {
  const queryClient = useQueryClient();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [isBulkBusy, setIsBulkBusy] = useState(false);
  const [zoomed, setZoomed] = useState<string | null>(null);
  // Per-row approval error messages (e.g. EVENT_FULL)
  const [approveErrors, setApproveErrors] = useState<Record<string, string>>({});

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Review modal state (handles both rejection & correction request)
  const [dialogModal, setDialogModal] = useState<ReviewModalState>({
    isOpen: false,
    mode: "reject",
    isBulk: false,
    targetId: null,
  });
  const [noteText, setNoteText] = useState("");

  // History timeline view modal
  const [historyModalItem, setHistoryModalItem] = useState<PendingRegistration | null>(null);

  // Pagination state
  const [page, setPage] = useState(1);

  // Filter state
  const [eventSlug, setEventSlug] = useState("");
  const [college, setCollege] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const debouncedCollege = useDebouncedValue(college, 300);

  // Keyboard accessibility: Escape to close modals
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setZoomed(null);
        setHistoryModalItem(null);
        if (dialogModal.isOpen) {
          setDialogModal({ isOpen: false, mode: "reject", isBulk: false, targetId: null });
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialogModal.isOpen]);

  // Fetch available events
  const { data: events = [] } = useQuery<EventItem[]>({
    queryKey: ["pr-events"],
    queryFn: () =>
      fetch("/api/admin/events")
        .then((r) => (r.ok ? r.json() : getEvents()))
        .catch(() => getEvents()),
  });

  // Fetch queue (auto-refetches when queryKey deps change)
  const queueKey = ["pr-queue", { page, eventSlug, college: debouncedCollege, statusFilter, from, to, code }] as const;

  const {
    data: queueData,
    isLoading: loading,
    isFetching,
  } = useQuery({
    queryKey: queueKey,
    queryFn: ({ signal }) =>
      getPendingQueue(
        code,
        {
          event: eventSlug || undefined,
          college: debouncedCollege || undefined,
          status: statusFilter || undefined,
          from: from || undefined,
          to: to || undefined,
          page,
          limit: PAGE_LIMIT,
        },
        signal
      ),
  });

  const items: PendingRegistration[] = queueData?.items ?? [];
  const totalPages = queueData?.pagination?.totalPages ?? 1;
  const total = queueData?.pagination?.total ?? 0;

  // Reset selection when queue refreshes
  useEffect(() => {
    setSelectedIds(new Set());
  }, [queueData]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [eventSlug, debouncedCollege, statusFilter, from, to, code]);

  function invalidateQueue() {
    queryClient.invalidateQueries({ queryKey: ["pr-queue"] });
    queryClient.invalidateQueries({ queryKey: ["pr-stats"] });
    queryClient.invalidateQueries({ queryKey: ["admin-pending-count"] });
    queryClient.invalidateQueries({ queryKey: ["admin-events"] });
    queryClient.invalidateQueries({ queryKey: ["admin-stats"] });
  }

  function handleToggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleToggleSelectAll() {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i._id)));
    }
  }

  async function handleApprove(id: string) {
    setBusyId(id);
    setApproveErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      await approveRegistration(id, code);
      invalidateQueue();
    } catch (err: any) {
      const msg =
        err?.message ||
        (err?.code === "EVENT_FULL"
          ? "This event has reached its maximum registration capacity."
          : "Approval failed. Please try again.");
      setApproveErrors((prev) => ({ ...prev, [id]: msg }));
    } finally {
      setBusyId(null);
    }
  }

  async function handlePromote(id: string) {
    setBusyId(id);
    setApproveErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      await promoteWaitlistedRegistration(id, code);
      invalidateQueue();
    } catch (err: any) {
      const msg =
        err?.message || "Could not promote waitlisted registration.";
      setApproveErrors((prev) => ({ ...prev, [id]: msg }));
    } finally {
      setBusyId(null);
    }
  }

  function openRejectModal(id: string) {
    setNoteText("Payment screenshot could not be verified");
    setDialogModal({ isOpen: true, mode: "reject", isBulk: false, targetId: id });
  }

  function openCorrectionModal(id: string) {
    setNoteText("UTR number is unreadable in screenshot. Please re-upload clearer image.");
    setDialogModal({ isOpen: true, mode: "correction", isBulk: false, targetId: id });
  }

  function openBulkRejectModal() {
    setNoteText("Payment screenshot could not be verified");
    setDialogModal({ isOpen: true, mode: "reject", isBulk: true, targetId: null });
  }

  async function confirmDialog() {
    if (dialogModal.mode === "correction" && dialogModal.targetId) {
      setBusyId(dialogModal.targetId);
      try {
        await requestCorrection(dialogModal.targetId, noteText || "Correction required", code);
        setDialogModal({ isOpen: false, mode: "reject", isBulk: false, targetId: null });
        invalidateQueue();
      } finally {
        setBusyId(null);
      }
    } else if (dialogModal.isBulk) {
      setIsBulkBusy(true);
      try {
        await bulkRejectRegistrations(Array.from(selectedIds), noteText || undefined, code);
        setDialogModal({ isOpen: false, mode: "reject", isBulk: false, targetId: null });
        setSelectedIds(new Set());
        invalidateQueue();
      } finally {
        setIsBulkBusy(false);
      }
    } else if (dialogModal.targetId) {
      setBusyId(dialogModal.targetId);
      try {
        await rejectRegistration(dialogModal.targetId, code, noteText || undefined);
        setDialogModal({ isOpen: false, mode: "reject", isBulk: false, targetId: null });
        invalidateQueue();
      } finally {
        setBusyId(null);
      }
    }
  }

  async function handleBulkApprove() {
    if (selectedIds.size === 0) return;
    setIsBulkBusy(true);
    try {
      await bulkApproveRegistrations(Array.from(selectedIds), code);
      setSelectedIds(new Set());
      invalidateQueue();
    } finally {
      setIsBulkBusy(false);
    }
  }

  async function handlePageChange(newPage: number) {
    if (newPage < 1 || newPage > totalPages) return;
    setPage(newPage);
  }

  const hasActiveFilters = Boolean(eventSlug || college || statusFilter || from || to);

  function handleClearFilters() {
    setEventSlug("");
    setCollege("");
    setStatusFilter("");
    setFrom("");
    setTo("");
  }

  async function handleResolveDuplicate(
    id: string,
    action: "confirm_duplicate" | "mark_legitimate" | "link" | "ignore",
    notes?: string
  ) {
    setBusyId(id);
    try {
      await resolveDuplicate(id, { action, notes });
      invalidateQueue();
    } finally {
      setBusyId(null);
    }
  }

  const isAllSelected = items.length > 0 && selectedIds.size === items.length;

  return {
    items,
    events,
    busyId,
    isBulkBusy,
    zoomed,
    loading: loading || isFetching,
    selectedIds,
    dialogModal,
    noteText,
    historyModalItem,
    approveErrors,
    page,
    totalPages,
    total,
    eventSlug,
    college,
    statusFilter,
    from,
    to,
    hasActiveFilters,
    isAllSelected,
    setZoomed,
    setDialogModal,
    setNoteText,
    setHistoryModalItem,
    setEventSlug,
    setCollege,
    setStatusFilter,
    setFrom,
    setTo,
    handleToggleSelect,
    handleToggleSelectAll,
    handleApprove,
    handlePromote,
    openRejectModal,
    openCorrectionModal,
    openBulkRejectModal,
    confirmDialog,
    handleBulkApprove,
    handlePageChange,
    handleClearFilters,
    handleResolveDuplicate,
    setSelectedIds,
  };
}
