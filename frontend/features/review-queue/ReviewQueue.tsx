"use client";

import { useReviewQueue } from "./useReviewQueue";
import { QueueFilters } from "./QueueFilters";
import { QueueTable } from "./QueueTable";
import { QueuePagination } from "./QueuePagination";
import { ReviewDialog } from "./ReviewDialog";

export function ReviewQueue({ code }: { code?: string }) {
  const {
    items,
    events,
    busyId,
    isBulkBusy,
    loading,
    selectedIds,
    dialogModal,
    noteText,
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
    setDialogModal,
    setNoteText,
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
    openBulkRejectModal,
    confirmDialog,
    handleBulkApprove,
    handlePageChange,
    handleClearFilters,
    setSelectedIds,
    handleResolveDuplicate,
  } = useReviewQueue(code);

  return (
    <>
      <QueueFilters
        events={events}
        eventSlug={eventSlug}
        college={college}
        statusFilter={statusFilter}
        from={from}
        to={to}
        total={total}
        loading={loading}
        hasActiveFilters={hasActiveFilters}
        onEventChange={setEventSlug}
        onCollegeChange={setCollege}
        onStatusChange={setStatusFilter}
        onFromChange={setFrom}
        onToChange={setTo}
        onClearFilters={handleClearFilters}
      />

      <QueueTable
        items={items}
        loading={loading}
        hasActiveFilters={hasActiveFilters}
        selectedIds={selectedIds}
        busyId={busyId}
        isBulkBusy={isBulkBusy}
        isAllSelected={isAllSelected}
        selectedCount={selectedIds.size}
        approveErrors={approveErrors}
        onToggleSelect={handleToggleSelect}
        onToggleSelectAll={handleToggleSelectAll}
        onApprove={handleApprove}
        onPromote={handlePromote}
        onOpenRejectModal={openRejectModal}
        onBulkApprove={handleBulkApprove}
        onBulkReject={openBulkRejectModal}
        onDeselectAll={() => setSelectedIds(new Set())}
        onResolveDuplicate={handleResolveDuplicate}
      />

      <QueuePagination
        page={page}
        totalPages={totalPages}
        loading={loading}
        onPageChange={handlePageChange}
      />

      <ReviewDialog
        dialogModal={dialogModal}
        selectedCount={selectedIds.size}
        noteText={noteText}
        onNoteChange={setNoteText}
        onCancel={() => setDialogModal({ isOpen: false, isBulk: false, targetId: null })}
        onConfirm={confirmDialog}
      />

    </>
  );
}

export default ReviewQueue;
