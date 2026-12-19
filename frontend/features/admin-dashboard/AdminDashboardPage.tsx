"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Header from "@/components/Header";
import PRQueue from "@/components/PRQueue";
import { ArrowUpRight } from "@/lib/icons";
import { createEmptyEventForm } from "@/lib/admin-event-form";
import { useAdminDashboard } from "./useAdminDashboard";
import { AdminStatsPanel } from "./AdminStatsPanel";
import { AdminTabBar, type AdminTabKey } from "./AdminTabBar";
import { AdminEventsPanel } from "./AdminEventsPanel";
import { AdminMembersPanel } from "./AdminMembersPanel";
import { AdminExportModal } from "./AdminExportModal";
import { AdminReconciliationPanel } from "./AdminReconciliationPanel";
import { NotificationOutboxPanel } from "./NotificationOutboxPanel";
import { CreateEventModal } from "./modals/CreateEventModal";
import { EditEventModal } from "./modals/EditEventModal";
import { CapacityOverrideModal } from "./modals/CapacityOverrideModal";
import { EventLifecycleConfirmModal } from "./modals/EventLifecycleConfirmModal";
import { CreateMemberModal } from "./modals/CreateMemberModal";
import { EditMemberModal } from "./modals/EditMemberModal";
import { ResetPinModal } from "./modals/ResetPinModal";
import { ClubSettingsModal } from "./modals/ClubSettingsModal";

const VALID_TABS: ReadonlySet<AdminTabKey> = new Set([
  "approvals",
  "events",
  "team",
  "payments",
  "notifications",
]);

function resolveTab(rawTab: string | null): AdminTabKey {
  if (rawTab && VALID_TABS.has(rawTab as AdminTabKey)) {
    return rawTab as AdminTabKey;
  }
  return "approvals";
}

function AdminDashboardContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = resolveTab(searchParams.get("tab"));

  const [showExportModal, setShowExportModal] = useState(false);

  const {
    club,
    members,
    events,
    isFetchingEvents,
    stats,
    eventStatsMap,
    pendingCount,
    paymentAlertCount,
    notificationAlertCount,
    msg,
    setMsg,
    eventForm,
    setEventForm,
    showCreateEventModal,
    setShowCreateEventModal,
    isCreatingEvent,
    memberForm,
    setMemberForm,
    showCreateMemberModal,
    setShowCreateMemberModal,
    isCreatingMember,
    newPin,
    setNewPin,
    editEventModal,
    setEditEventModal,
    editEventForm,
    setEditEventForm,
    isSavingEvent,
    editEventError,
    busyEventId,
    busyEventAction,
    lifecycleFeedback,
    setLifecycleFeedback,
    postCreateFeedback,
    dismissPostCreateFeedback,
    lifecycleConfirm,
    requestLifecycleAction,
    requestWaitlistToggle,
    closeLifecycleConfirm,
    confirmLifecycleAction,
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
    openDuplicateEvent,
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

  function handleSelectTab(tab: AdminTabKey) {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === "approvals") {
      params.delete("tab");
    } else {
      params.set("tab", tab);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function handleOpenCreateEvent() {
    setMsg("");
    setEventForm(createEmptyEventForm("draft"));
    setShowCreateEventModal(true);
  }

  function handleOpenCreateMember() {
    setMsg("");
    setShowCreateMemberModal(true);
  }

  return (
    <>
      <Header showNav />
      <main className="page-shell space-y-5">
        <AdminStatsPanel
          club={club}
          eventCount={events.length}
          memberCount={members.length}
          pendingCount={pendingCount}
          paymentAlertCount={paymentAlertCount}
          notificationAlertCount={notificationAlertCount}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenSettings={openSettingsModal}
          onOpenExport={() => setShowExportModal(true)}
        />

        <AdminTabBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          pendingCount={pendingCount}
          eventCount={events.length}
          memberCount={members.length}
          paymentAlertCount={paymentAlertCount}
          notificationAlertCount={notificationAlertCount}
        />

        {msg && !showCreateEventModal && !showCreateMemberModal && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
            {msg}
          </div>
        )}

        {activeTab === "approvals" && (
          <section
            id="admin-panel-approvals"
            role="tabpanel"
            aria-labelledby="admin-tab-approvals"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-900">
                  Registration Verification Queue
                </h2>
                <p className="text-xs text-zinc-500">
                  Review flagged registrations, resolve duplicate flags, and approve or
                  request corrections.
                </p>
              </div>
              <Link
                href="/admin/audit"
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900"
              >
                <span>View processed audit history</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>
            <PRQueue />
          </section>
        )}

        {activeTab === "events" && (
          <div
            id="admin-panel-events"
            role="tabpanel"
            aria-labelledby="admin-tab-events"
          >
            <AdminEventsPanel
              events={events}
              stats={stats}
              eventStatsMap={eventStatsMap}
              isFetchingEvents={isFetchingEvents}
              busyEventId={busyEventId}
              busyEventAction={busyEventAction}
              lifecycleFeedback={lifecycleFeedback}
              onDismissLifecycleFeedback={() => setLifecycleFeedback(null)}
              postCreateFeedback={postCreateFeedback}
              onDismissPostCreateFeedback={dismissPostCreateFeedback}
              clubSlug={club?.slug ?? ""}
              onOpenCreateEvent={handleOpenCreateEvent}
              onOpenEditEvent={openEditEvent}
              onOpenDuplicateEvent={openDuplicateEvent}
              onOpenCapacityOverride={openCapacityOverride}
              onDeleteEvent={handleDeleteEvent}
              onLifecycleAction={requestLifecycleAction}
              onToggleWaitlist={requestWaitlistToggle}
            />
          </div>
        )}

        {activeTab === "team" && (
          <div
            id="admin-panel-team"
            role="tabpanel"
            aria-labelledby="admin-tab-team"
          >
            <AdminMembersPanel
              club={club}
              members={members}
              newPin={newPin}
              onDismissNewPin={() => setNewPin(null)}
              copiedMemberCode={copiedMemberCode}
              siteUrl={siteUrl}
              onOpenCreateMember={handleOpenCreateMember}
              onOpenEditMember={openEditMember}
              onResetPin={handleResetPin}
              onDeleteMember={handleDeleteMember}
              onCopyMemberLink={handleCopyMemberLink}
            />
          </div>
        )}

        {activeTab === "payments" && (
          <div
            id="admin-panel-payments"
            role="tabpanel"
            aria-labelledby="admin-tab-payments"
            className="space-y-5"
          >
            <AdminReconciliationPanel />
          </div>
        )}

        {activeTab === "notifications" && (
          <div
            id="admin-panel-notifications"
            role="tabpanel"
            aria-labelledby="admin-tab-notifications"
            className="space-y-5"
          >
            <NotificationOutboxPanel />
          </div>
        )}

        {/* Modals */}
        <AdminExportModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          events={events}
        />

        <CreateEventModal
          isOpen={showCreateEventModal}
          onClose={() => {
            setMsg("");
            setShowCreateEventModal(false);
          }}
          eventForm={eventForm}
          existingEvents={events}
          club={club}
          onEventFormChange={setEventForm}
          onCreateEvent={createEvent}
          errorMsg={msg}
          isSubmitting={isCreatingEvent}
        />

        <EditEventModal
          isOpen={editEventModal.isOpen}
          event={editEventModal.event}
          existingEvents={events}
          club={club}
          editEventForm={editEventForm}
          onEditEventFormChange={setEditEventForm}
          onClose={() => setEditEventModal({ isOpen: false, event: null })}
          onSaveEvent={handleSaveEvent}
          isSubmitting={isSavingEvent}
          errorMsg={editEventError}
        />

        <EventLifecycleConfirmModal
          isOpen={lifecycleConfirm.isOpen}
          event={lifecycleConfirm.event}
          spec={lifecycleConfirm.spec}
          isSubmitting={Boolean(busyEventId)}
          errorMsg={lifecycleConfirm.errorMsg}
          onClose={closeLifecycleConfirm}
          onConfirm={confirmLifecycleAction}
        />

        <CapacityOverrideModal
          isOpen={capacityModal.isOpen}
          event={capacityModal.event}
          capacityForm={capacityForm}
          onCapacityFormChange={setCapacityForm}
          capacityHistory={capacityHistory}
          capacityLoading={capacityLoading}
          capacitySaving={capacitySaving}
          capacityMsg={capacityMsg}
          onClose={() => setCapacityModal({ isOpen: false, event: null })}
          onSaveCapacityOverride={handleSaveCapacityOverride}
        />

        <CreateMemberModal
          isOpen={showCreateMemberModal}
          onClose={() => {
            setMsg("");
            setShowCreateMemberModal(false);
          }}
          memberForm={memberForm}
          onMemberFormChange={setMemberForm}
          onCreateMember={createMember}
          errorMsg={msg}
          isSubmitting={isCreatingMember}
        />

        <EditMemberModal
          isOpen={editMemberModal.isOpen}
          member={editMemberModal.member}
          editMemberName={editMemberName}
          onEditMemberNameChange={setEditMemberName}
          onClose={() => setEditMemberModal({ isOpen: false, member: null })}
          onSaveMember={handleSaveMember}
        />

        <ResetPinModal
          result={resetPinResult}
          onClose={() => setResetPinResult(null)}
        />

        <ClubSettingsModal
          isOpen={showSettingsModal}
          onClose={() => setShowSettingsModal(false)}
          settingsForm={settingsForm}
          onSettingsFormChange={setSettingsForm}
          onSaveSettings={handleSaveSettings}
          isSaving={isSaving}
          settingsMsg={settingsMsg}
        />
      </main>
    </>
  );
}

export function AdminDashboardPage() {
  return (
    <Suspense
      fallback={
        <>
          <Header showNav />
          <main className="page-shell space-y-5">
            <div className="surface-card flex flex-col items-center justify-center space-y-3 p-12">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
              <p className="font-mono text-xs text-zinc-400">
                Loading admin control center…
              </p>
            </div>
          </main>
        </>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}

export default AdminDashboardPage;
