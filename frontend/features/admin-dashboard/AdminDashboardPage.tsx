"use client";

import { useState } from "react";
import Header from "@/components/Header";
import PRQueue from "@/components/PRQueue";
import { Settings } from "@/lib/icons";
import { useAdminDashboard } from "./useAdminDashboard";
import { AdminStatsPanel } from "./AdminStatsPanel";
import { AdminLeaderboard } from "./AdminLeaderboard";
import { AdminAuditTable } from "./AdminAuditTable";
import { AdminExportModal } from "./AdminExportModal";
import { AdminReconciliationPanel } from "./AdminReconciliationPanel";

export function AdminDashboardPage() {
  const [showExportModal, setShowExportModal] = useState(false);
  const {
    club,
    members,
    events,
    stats,
    eventStatsMap,
    msg,
    eventForm,
    setEventForm,
    memberForm,
    setMemberForm,
    newPin,
    editEventModal,
    setEditEventModal,
    editEventForm,
    setEditEventForm,
    capacityModal,
    setCapacityModal,
    capacityForm,
    setCapacityForm,
    capacityHistory,
    capacityLoading,
    capacitySaving,
    capacityMsg,
    editMemberModal,
    setEditMemberModal,
    editMemberName,
    setEditMemberName,
    resetPinResult,
    setResetPinResult,
    copiedMemberCode,
    showSettingsModal,
    setShowSettingsModal,
    settingsForm,
    setSettingsForm,
    isSaving,
    settingsMsg,
    createEvent,
    openEditEvent,
    openCapacityOverride,
    handleSaveCapacityOverride,
    handleSaveEvent,
    handleDeleteEvent,
    createMember,
    openEditMember,
    handleSaveMember,
    handleResetPin,
    handleDeleteMember,
    openSettingsModal,
    handleSaveSettings,
    handleCopyMemberLink,
    siteUrl,
  } = useAdminDashboard();

  return (
    <>
      <Header showNav />
      <main className="page-shell space-y-6">
        <AdminStatsPanel
          club={club}
          eventCount={events.length}
          memberCount={members.length}
          onOpenSettings={openSettingsModal}
          onOpenExport={() => setShowExportModal(true)}
        />

        {msg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
            {msg}
          </div>
        )}

        <AdminLeaderboard
          events={events}
          stats={stats}
          eventStatsMap={eventStatsMap}
          eventForm={eventForm}
          onEventFormChange={setEventForm}
          onCreateEvent={createEvent}
          onOpenEditEvent={openEditEvent}
          onOpenCapacityOverride={openCapacityOverride}
          onDeleteEvent={handleDeleteEvent}
        />

        <AdminAuditTable
          club={club}
          members={members}
          memberForm={memberForm}
          newPin={newPin}
          copiedMemberCode={copiedMemberCode}
          siteUrl={siteUrl}
          onMemberFormChange={setMemberForm}
          onCreateMember={createMember}
          onOpenEditMember={openEditMember}
          onResetPin={handleResetPin}
          onDeleteMember={handleDeleteMember}
          onCopyMemberLink={handleCopyMemberLink}
        />

        {/* Approvals Queue */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-900">
              Registration Verification Queue
            </h2>
          </div>
          <PRQueue />
        </section>

        {/* Payment Reconciliation Queue */}
        <AdminReconciliationPanel />

        {/* Export Data Modal */}
        <AdminExportModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          events={events}
        />

        {/* Edit Event Modal */}
        {editEventModal.isOpen && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-event-title">
            <div className="modal-panel max-w-lg space-y-4 shadow-elevated">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                <h3 id="edit-event-title" className="min-w-0 break-words text-sm font-bold text-zinc-900">
                  Edit Event: {editEventModal.event?.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditEventModal({ isOpen: false, event: null })}
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  aria-label="Close edit event dialog"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveEvent} className="space-y-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                    Event Title
                  </label>
                  <input
                    required
                    value={editEventForm.name}
                    onChange={(e) =>
                      setEditEventForm({ ...editEventForm, name: e.target.value })
                    }
                    className="field-input text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                      Fee (₹)
                    </label>
                    <input
                      type="number"
                      value={editEventForm.fee}
                      onChange={(e) =>
                        setEditEventForm({ ...editEventForm, fee: e.target.value })
                      }
                      className="field-input text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                      Seat Capacity
                    </label>
                    <input
                      type="number"
                      placeholder="Unlimited"
                      value={editEventForm.capacity}
                      onChange={(e) =>
                        setEditEventForm({
                          ...editEventForm,
                          capacity: e.target.value,
                        })
                      }
                      className="field-input text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                      Venue
                    </label>
                    <input
                      value={editEventForm.venue}
                      onChange={(e) =>
                        setEditEventForm({
                          ...editEventForm,
                          venue: e.target.value,
                        })
                      }
                      className="field-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={editEventForm.date}
                      onChange={(e) =>
                        setEditEventForm({
                          ...editEventForm,
                          date: e.target.value,
                        })
                      }
                      className="field-input text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={editEventForm.description}
                    onChange={(e) =>
                      setEditEventForm({
                        ...editEventForm,
                        description: e.target.value,
                      })
                    }
                    className="field-input text-xs"
                  />
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setEditEventModal({ isOpen: false, event: null })
                    }
                    className="btn-secondary px-3 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary px-4 py-2 text-xs">
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Capacity Override & Audit History Modal */}
        {capacityModal.isOpen && capacityModal.event && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="capacity-override-title"
          >
            <div className="modal-panel max-w-lg space-y-4 shadow-elevated">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                <div className="min-w-0">
                  <span className="pill-chip">Admin Capacity Override</span>
                  <h3
                    id="capacity-override-title"
                    className="mt-1.5 min-w-0 break-words text-sm font-bold text-zinc-900"
                  >
                    {capacityModal.event.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCapacityModal({ isOpen: false, event: null })}
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  aria-label="Close capacity override dialog"
                >
                  ✕
                </button>
              </div>

              {/* Current Metrics */}
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 p-3 text-center text-xs font-mono">
                <div>
                  <div className="text-[10px] uppercase text-zinc-400">Approved</div>
                  <div className="mt-0.5 font-bold text-zinc-900">
                    {capacityModal.event.approvedCount ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-zinc-400">Capacity</div>
                  <div className="mt-0.5 font-bold text-zinc-900">
                    {capacityModal.event.capacity !== null &&
                    capacityModal.event.capacity !== undefined
                      ? capacityModal.event.capacity
                      : "∞"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-zinc-400">Waitlisted</div>
                  <div className="mt-0.5 font-bold text-purple-700">
                    {capacityModal.event.waitlistedCount ?? 0}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveCapacityOverride} className="space-y-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                    New Maximum Capacity (Leave blank for unlimited)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="Unlimited"
                    value={capacityForm.capacity}
                    onChange={(e) =>
                      setCapacityForm({ ...capacityForm, capacity: e.target.value })
                    }
                    className="field-input text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                    Override Reason (Required for audit trail) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Expanded to Main Auditorium (+25 seats)"
                    value={capacityForm.reason}
                    onChange={(e) =>
                      setCapacityForm({ ...capacityForm, reason: e.target.value })
                    }
                    className="field-input text-xs"
                  />
                </div>

                <div className="space-y-2 rounded-lg border border-zinc-200/70 bg-zinc-50/70 p-3 text-xs">
                  <label className="flex items-center gap-2 text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={capacityForm.waitlistEnabled}
                      onChange={(e) =>
                        setCapacityForm({
                          ...capacityForm,
                          waitlistEnabled: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-zinc-300 text-brand-600"
                    />
                    <span>Allow waitlist registrations when event is full</span>
                  </label>
                  <label className="flex items-center gap-2 text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={capacityForm.promoteWaitlist}
                      onChange={(e) =>
                        setCapacityForm({
                          ...capacityForm,
                          promoteWaitlist: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-zinc-300 text-brand-600"
                    />
                    <span>Automatically promote waitlisted attendees when capacity increases</span>
                  </label>
                </div>

                {capacityMsg && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                      capacityMsg.type === "success"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {capacityMsg.text}
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
                  <button
                    type="button"
                    onClick={() => setCapacityModal({ isOpen: false, event: null })}
                    className="btn-secondary px-3 py-2 text-xs"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={capacitySaving}
                    className="btn-primary px-4 py-2 text-xs"
                  >
                    {capacitySaving ? "Saving Override..." : "Apply Capacity Override"}
                  </button>
                </div>
              </form>

              {/* Capacity Audit History */}
              <div className="border-t border-zinc-100 pt-3 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                  <span>Capacity Audit History</span>
                  <span>{capacityHistory.length} entries</span>
                </div>

                {capacityLoading ? (
                  <p className="text-xs text-zinc-400 font-mono">Loading audit history...</p>
                ) : capacityHistory.length === 0 ? (
                  <p className="text-xs text-zinc-400">No capacity changes recorded yet.</p>
                ) : (
                  <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                    {capacityHistory.map((entry, idx) => (
                      <div
                        key={entry._id || `${entry.timestamp}-${idx}`}
                        className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                          <span
                            className={`font-semibold ${
                              entry.isOverride ? "text-amber-700" : "text-zinc-800"
                            }`}
                          >
                            {entry.action.replace(/_/g, " ").toUpperCase()}
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            {entry.timestamp
                              ? new Date(entry.timestamp).toLocaleString()
                              : "—"}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-zinc-700">
                          {entry.previousCapacity === null ? "Unlimited" : entry.previousCapacity}{" "}
                          → {entry.newCapacity === null ? "Unlimited" : entry.newCapacity}{" "}
                          <span className="text-zinc-400">
                            (approved at change: {entry.approvedCountAtChange})
                          </span>
                        </div>
                        {entry.reason && (
                          <p className="text-[11px] text-zinc-600">{entry.reason}</p>
                        )}
                        {entry.performedBy && (
                          <p className="font-mono text-[10px] text-zinc-400">
                            By: {entry.performedBy}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Edit Member Modal */}
        {editMemberModal.isOpen && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-member-title">
            <div className="modal-panel max-w-sm space-y-4 shadow-elevated">
              <h3 id="edit-member-title" className="break-words text-sm font-bold text-zinc-900">
                Edit PR Member: {editMemberModal.member?.code}
              </h3>
              <form onSubmit={handleSaveMember} className="space-y-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                    Full Name
                  </label>
                  <input
                    required
                    value={editMemberName}
                    onChange={(e) => setEditMemberName(e.target.value)}
                    className="field-input text-xs"
                    autoFocus
                  />
                </div>
                <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setEditMemberModal({ isOpen: false, member: null })
                    }
                    className="btn-secondary px-3 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary px-4 py-2 text-xs">
                    Save Member
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Reset PIN Result Dialog */}
        {resetPinResult && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-pin-title">
            <div className="modal-panel max-w-sm space-y-4 shadow-elevated">
              <h3 id="reset-pin-title" className="text-sm font-bold text-zinc-900">
                New PIN Generated
              </h3>
              <p className="text-xs text-zinc-500">
                A new 6-digit login PIN was generated for{" "}
                <strong className="text-zinc-800">{resetPinResult.name}</strong> ({resetPinResult.code}):
              </p>
              <div className="rounded-lg border border-brand-200 bg-brand-50/70 p-4 text-center">
                <p className="text-[10px] font-mono uppercase tracking-wider text-brand-600">
                  Temporary Access PIN
                </p>
                <p className="mt-1 break-all font-mono text-2xl font-bold tracking-widest text-brand-900">
                  {resetPinResult.pin}
                </p>
              </div>
              <p className="text-[11px] text-zinc-400 font-mono">
                Share this PIN directly with the member. It will not be displayed again.
              </p>
              <div className="flex justify-end border-t border-zinc-100 pt-2">
                <button
                  type="button"
                  onClick={() => setResetPinResult(null)}
                  className="btn-primary w-full px-4 py-2 text-xs min-[400px]:w-auto"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Club Settings Modal */}
        {showSettingsModal && (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="club-settings-title">
            <div className="modal-panel space-y-4 shadow-elevated">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Settings size={14} className="shrink-0 text-zinc-500" aria-hidden="true" />
                  <h3 id="club-settings-title" className="text-sm font-bold text-zinc-900">Club Settings</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  aria-label="Close settings"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                    Club Name
                  </label>
                  <input
                    required
                    value={settingsForm.name}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, name: e.target.value })
                    }
                    className="field-input text-xs"
                    placeholder="Your club name"
                  />
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 space-y-3">
                  <p className="text-[10px] font-mono uppercase text-zinc-400 tracking-wider">
                    Change Password <span className="normal-case text-zinc-300">(optional)</span>
                  </p>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                      Current Password
                    </label>
                    <input
                      type="password"
                      value={settingsForm.currentPassword}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, currentPassword: e.target.value })
                      }
                      className="field-input text-xs"
                      placeholder="Required only when changing password"
                      autoComplete="current-password"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                      New Password
                    </label>
                    <input
                      type="password"
                      value={settingsForm.newPassword}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, newPassword: e.target.value })
                      }
                      className="field-input text-xs"
                      placeholder="Leave blank to keep current password"
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                {settingsMsg && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                      settingsMsg.type === "success"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {settingsMsg.text}
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-2 min-[400px]:flex-row min-[400px]:justify-end">
                  <button
                    type="button"
                    onClick={() => setShowSettingsModal(false)}
                    className="btn-secondary px-3 py-2 text-xs"
                    disabled={isSaving}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary px-4 py-2 text-xs disabled:opacity-60"
                    disabled={isSaving}
                  >
                    {isSaving ? "Saving…" : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

export default AdminDashboardPage;
