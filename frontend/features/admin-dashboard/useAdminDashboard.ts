"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getPendingQueue } from "@/lib/api/review-queue";
import { getAdminReconciliationQueue } from "@/lib/api/payments";
import { getAdminNotificationOutbox } from "@/lib/api/notifications";
import {
  executeAdminEventMutation,
  getEventActionConfirmationSpec,
  invalidateEventMutationQueries,
  type EventActionConfirmationSpec,
  type EventLifecycleAction,
  type EventMutationAction,
} from "@/lib/admin-event-lifecycle";
import {
  combineDateAndTime,
  splitDateAndTime,
  validateEventFormInput,
} from "@/lib/admin-event-form";
import type { EventFormState } from "./modals/CreateEventModal";
import type { EditEventFormState } from "./modals/EditEventModal";
import type {
  CapacityHistoryEntry,
  ClubInfo,
  EventItem,
  EventStat,
  Member,
} from "./admin-dashboard.types";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export function useAdminDashboard() {
  const queryClient = useQueryClient();

  const [eventForm, setEventForm] = useState<EventFormState>({
    name: "",
    slug: "",
    description: "",
    venue: "",
    fee: "",
    date: "",
    time: "",
    registrationDeadline: "",
    registrationDeadlineTime: "",
    capacity: "",
    status: "open",
    waitlistEnabled: true,
  });
  const [memberForm, setMemberForm] = useState({
    name: "",
    code: "",
    password: "",
  });
  const [newPin, setNewPin] = useState<{ code: string; pin: string } | null>(
    null,
  );
  const [msg, setMsg] = useState("");
  const [showCreateEventModal, setShowCreateEventModal] = useState(false);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);
  const [showCreateMemberModal, setShowCreateMemberModal] = useState(false);
  const [isCreatingMember, setIsCreatingMember] = useState(false);

  // Edit Event Modal State
  const [editEventModal, setEditEventModal] = useState<{
    isOpen: boolean;
    event: EventItem | null;
  }>({ isOpen: false, event: null });
  const [editEventForm, setEditEventForm] = useState<EditEventFormState>({
    name: "",
    description: "",
    venue: "",
    fee: "",
    date: "",
    time: "",
    registrationDeadline: "",
    registrationDeadlineTime: "",
    capacity: "",
    status: "open",
    waitlistEnabled: true,
  });
  const [isSavingEvent, setIsSavingEvent] = useState(false);
  const [editEventError, setEditEventError] = useState<string | null>(null);

  // Event Lifecycle & Waitlist Action State
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [busyEventAction, setBusyEventAction] = useState<string | null>(null);
  const [lifecycleFeedback, setLifecycleFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [lifecycleConfirm, setLifecycleConfirm] = useState<{
    isOpen: boolean;
    event: EventItem | null;
    action: EventMutationAction | null;
    payload?: { waitlistEnabled?: boolean };
    spec: EventActionConfirmationSpec | null;
    errorMsg: string | null;
  }>({
    isOpen: false,
    event: null,
    action: null,
    spec: null,
    errorMsg: null,
  });

  // Edit Member Modal State
  const [editMemberModal, setEditMemberModal] = useState<{
    isOpen: boolean;
    member: Member | null;
  }>({ isOpen: false, member: null });
  const [editMemberName, setEditMemberName] = useState("");

  // Reset PIN Dialog Modal State
  const [resetPinResult, setResetPinResult] = useState<{
    name: string;
    code: string;
    pin: string;
  } | null>(null);
  const [copiedMemberCode, setCopiedMemberCode] = useState<string | null>(null);

  // Club Settings Modal State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    name: "",
    currentPassword: "",
    newPassword: "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Capacity Override & Audit History Modal State
  const [capacityModal, setCapacityModal] = useState<{
    isOpen: boolean;
    event: EventItem | null;
  }>({ isOpen: false, event: null });
  const [capacityForm, setCapacityForm] = useState({
    capacity: "",
    reason: "",
    promoteWaitlist: true,
    waitlistEnabled: true,
  });
  const [capacityHistory, setCapacityHistory] = useState<
    CapacityHistoryEntry[]
  >([]);
  const [capacityLoading, setCapacityLoading] = useState(false);
  const [capacitySaving, setCapacitySaving] = useState(false);
  const [capacityMsg, setCapacityMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // ── TanStack Query: data fetching ──────────────────────────────────────────

  const { data: club = null } = useQuery<ClubInfo | null>({
    queryKey: ["admin-club"],
    queryFn: ({ signal }) =>
      fetch("/api/admin/club", { signal }).then((r) =>
        r.ok ? r.json() : null,
      ),
  });

  const { data: members = [] } = useQuery<Member[]>({
    queryKey: ["admin-members"],
    queryFn: ({ signal }) =>
      fetch("/api/admin/members", { signal }).then((r) =>
        r.ok ? r.json() : [],
      ),
  });

  const { data: events = [], isFetching: isFetchingEvents } = useQuery<
    EventItem[]
  >({
    queryKey: ["admin-events"],
    queryFn: ({ signal }) =>
      fetch("/api/admin/events", { signal }).then((r) =>
        r.ok ? r.json() : [],
      ),
  });

  const { data: statsData = [] } = useQuery<EventStat[]>({
    queryKey: ["admin-stats"],
    queryFn: ({ signal }) =>
      fetch("/api/admin/registrations/stats/summary", { signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((s) => (Array.isArray(s) ? s : [])),
  });

  const { data: pendingCountData } = useQuery({
    queryKey: ["admin-pending-count"],
    queryFn: ({ signal }) => getPendingQueue(undefined, { limit: 1 }, signal),
    staleTime: 15_000,
  });

  const { data: reconciliationAlertData } = useQuery({
    queryKey: ["admin-reconciliation-alert-count"],
    queryFn: () =>
      getAdminReconciliationQueue({
        status: "reconciliation_required",
        limit: 1,
      }),
    staleTime: 15_000,
  });

  const { data: notificationOutboxAlertData } = useQuery({
    queryKey: ["admin-notification-outbox", "attention", 1, 1],
    queryFn: () =>
      getAdminNotificationOutbox({ status: "attention", page: 1, limit: 1 }),
    staleTime: 15_000,
  });

  const pendingCount: number | null =
    typeof pendingCountData?.pagination?.total === "number"
      ? pendingCountData.pagination.total
      : null;

  const paymentAlertCount: number | null =
    typeof reconciliationAlertData?.pagination?.total === "number"
      ? reconciliationAlertData.pagination.total
      : null;

  const notificationAlertCount: number | null =
    notificationOutboxAlertData?.counts
      ? (notificationOutboxAlertData.counts.pending ?? 0) +
        (notificationOutboxAlertData.counts.failed ?? 0) +
        (notificationOutboxAlertData.counts.dead_letter ?? 0)
      : null;

  const stats: Record<string, number> = {};
  const eventStatsMap: Record<string, EventStat> = {};
  statsData.forEach((item) => {
    stats[item.slug] = item.count;
    if (item.eventId) {
      stats[item.eventId] = item.count;
      eventStatsMap[item.eventId] = item;
    }
    eventStatsMap[item.slug] = item;
  });

  function invalidateAll() {
    queryClient.invalidateQueries({ queryKey: ["admin-club"] });
    queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    queryClient.invalidateQueries({ queryKey: ["admin-events"] });
    queryClient.invalidateQueries({ queryKey: ["admin-stats"] });
  }

  // ── Mutations ──────────────────────────────────────────────────────────────

  async function createEvent(e: React.FormEvent): Promise<boolean> {
    e.preventDefault();
    setMsg("");
    const validation = validateEventFormInput(eventForm, {
      existingEvents: events,
    });
    if (!validation.valid) {
      setMsg(
        Object.values(validation.fieldErrors)[0] || "Review the event details.",
      );
      return false;
    }
    setIsCreatingEvent(true);
    try {
      const res = await fetch("/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...eventForm,
          fee: eventForm.fee ? Number(eventForm.fee) : 0,
          capacity: eventForm.capacity ? Number(eventForm.capacity) : null,
          date: combineDateAndTime(eventForm.date, eventForm.time) || null,
          registrationDeadline:
            combineDateAndTime(
              eventForm.registrationDeadline,
              eventForm.registrationDeadlineTime,
            ) || null,
        }),
      });
      if (res.ok) {
        setEventForm({
          name: "",
          slug: "",
          description: "",
          venue: "",
          fee: "",
          date: "",
          time: "",
          registrationDeadline: "",
          registrationDeadlineTime: "",
          capacity: "",
          status: "open",
          waitlistEnabled: true,
        });
        await invalidateEventMutationQueries(queryClient);
        return true;
      }
      const body = await res.json();
      setMsg(body.error || "Failed to create event");
      return false;
    } catch {
      setMsg("Network error while creating event");
      return false;
    } finally {
      setIsCreatingEvent(false);
    }
  }

  function openEditEvent(ev: EventItem) {
    setEditEventError(null);
    const eventDate = splitDateAndTime(ev.date);
    const registrationDeadline = splitDateAndTime(ev.registrationDeadline);
    setEditEventForm({
      name: ev.name,
      description: ev.description || "",
      venue: ev.venue || "",
      fee: ev.fee !== undefined ? String(ev.fee) : "0",
      date: eventDate.date,
      time: eventDate.time,
      registrationDeadline: registrationDeadline.date,
      registrationDeadlineTime: registrationDeadline.time,
      capacity:
        ev.capacity !== null && ev.capacity !== undefined
          ? String(ev.capacity)
          : "",
      status: ev.status || "open",
      waitlistEnabled: ev.waitlistEnabled !== false,
    });
    setEditEventModal({ isOpen: true, event: ev });
  }

  async function openCapacityOverride(ev: EventItem) {
    setCapacityForm({
      capacity:
        ev.capacity !== null && ev.capacity !== undefined
          ? String(ev.capacity)
          : "",
      reason: "",
      promoteWaitlist: true,
      waitlistEnabled: ev.waitlistEnabled !== false,
    });
    setCapacityMsg(null);
    setCapacityHistory(
      Array.isArray(ev.capacityHistory)
        ? [...ev.capacityHistory].reverse()
        : [],
    );
    setCapacityModal({ isOpen: true, event: ev });

    if (!ev._id) return;
    setCapacityLoading(true);
    try {
      const res = await fetch(`/api/admin/events/${ev._id}/capacity`, {
        cache: "no-store",
      });
      if (res.ok) {
        const body = await res.json();
        if (Array.isArray(body.capacityHistory)) {
          setCapacityHistory(body.capacityHistory);
        }
      }
    } catch {
      // Fallback to event's embedded history
    } finally {
      setCapacityLoading(false);
    }
  }

  async function handleSaveCapacityOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!capacityModal.event?._id) return;

    const trimmedReason = capacityForm.reason.trim();
    if (!trimmedReason) {
      setCapacityMsg({
        type: "error",
        text: "Please enter an audit reason for this capacity override.",
      });
      return;
    }

    const parsedCap =
      capacityForm.capacity.trim() === ""
        ? null
        : Number(capacityForm.capacity.trim());
    if (
      parsedCap !== null &&
      (!Number.isFinite(parsedCap) ||
        !Number.isInteger(parsedCap) ||
        parsedCap < 0)
    ) {
      setCapacityMsg({
        type: "error",
        text: "Capacity must be a non-negative whole number or blank for unlimited.",
      });
      return;
    }

    setCapacitySaving(true);
    setCapacityMsg(null);
    try {
      const res = await fetch(
        `/api/admin/events/${capacityModal.event._id}/capacity`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            capacity: parsedCap,
            reason: trimmedReason,
            override: true,
            promoteWaitlist: capacityForm.promoteWaitlist,
            waitlistEnabled: capacityForm.waitlistEnabled,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok) {
        setCapacityMsg({
          type: "error",
          text: body.error || "Failed to update capacity",
        });
        return;
      }

      const updatedHistory = Array.isArray(body.event?.capacityHistory)
        ? [...body.event.capacityHistory].reverse()
        : capacityHistory;
      setCapacityHistory(updatedHistory);
      setCapacityModal({
        isOpen: true,
        event: body.event || capacityModal.event,
      });
      setCapacityForm((prev) => ({ ...prev, reason: "" }));
      setCapacityMsg({
        type: "success",
        text:
          body.promotedCount > 0
            ? `Capacity updated. Promoted ${body.promotedCount} participant${body.promotedCount === 1 ? "" : "s"} from waitlist.`
            : "Capacity updated and recorded in audit history.",
      });

      await invalidateEventMutationQueries(queryClient);
    } catch {
      setCapacityMsg({
        type: "error",
        text: "Network error while updating capacity.",
      });
    } finally {
      setCapacitySaving(false);
    }
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!editEventModal.event?._id) return;
    const validation = validateEventFormInput(
      { ...editEventForm, slug: editEventModal.event.slug },
      { existingEvents: events, currentEventId: editEventModal.event._id },
    );
    if (!validation.valid) {
      setEditEventError(
        Object.values(validation.fieldErrors)[0] || "Review the event details.",
      );
      return;
    }
    setIsSavingEvent(true);
    setEditEventError(null);
    try {
      const res = await fetch(`/api/admin/events/${editEventModal.event._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editEventForm,
          fee: editEventForm.fee ? Number(editEventForm.fee) : 0,
          capacity: editEventForm.capacity
            ? Number(editEventForm.capacity)
            : null,
          date:
            combineDateAndTime(editEventForm.date, editEventForm.time) || null,
          registrationDeadline:
            combineDateAndTime(
              editEventForm.registrationDeadline,
              editEventForm.registrationDeadlineTime,
            ) || null,
        }),
      });
      if (res.ok) {
        setEditEventModal({ isOpen: false, event: null });
        setLifecycleFeedback({
          type: "success",
          text: `"${editEventForm.name}" updated.`,
        });
        await invalidateEventMutationQueries(queryClient);
      } else {
        const body = await res.json().catch(() => ({}));
        setEditEventError(body.error || "Failed to update event");
      }
    } catch {
      setEditEventError("Network error while updating event.");
    } finally {
      setIsSavingEvent(false);
    }
  }

  async function runEventMutation(
    ev: EventItem,
    action: EventMutationAction,
    payload?: { waitlistEnabled?: boolean },
  ) {
    if (!ev._id) return { ok: false, error: "Event ID missing", message: null };
    setBusyEventId(ev._id);
    setBusyEventAction(action);
    try {
      const result = await executeAdminEventMutation({
        queryClient,
        event: ev,
        action,
        payload,
      });
      if (result.ok && result.message) {
        setLifecycleFeedback({ type: "success", text: result.message });
      } else if (!result.ok && result.error) {
        setLifecycleFeedback({ type: "error", text: result.error });
      }
      return result;
    } finally {
      setBusyEventId(null);
      setBusyEventAction(null);
    }
  }

  function requestLifecycleAction(ev: EventItem, action: EventLifecycleAction) {
    setLifecycleFeedback(null);
    const spec = getEventActionConfirmationSpec(ev, action);
    if (spec.requiresConfirmation) {
      setLifecycleConfirm({
        isOpen: true,
        event: ev,
        action,
        spec,
        errorMsg: null,
      });
      return;
    }
    void runEventMutation(ev, action);
  }

  function requestWaitlistToggle(ev: EventItem, nextEnabled: boolean) {
    setLifecycleFeedback(null);
    const payload = { waitlistEnabled: nextEnabled };
    const spec = getEventActionConfirmationSpec(ev, "toggle_waitlist", payload);
    if (spec.requiresConfirmation) {
      setLifecycleConfirm({
        isOpen: true,
        event: ev,
        action: "toggle_waitlist",
        payload,
        spec,
        errorMsg: null,
      });
      return;
    }
    void runEventMutation(ev, "toggle_waitlist", payload);
  }

  function closeLifecycleConfirm() {
    if (busyEventId) return;
    setLifecycleConfirm({
      isOpen: false,
      event: null,
      action: null,
      spec: null,
      errorMsg: null,
    });
  }

  async function confirmLifecycleAction() {
    if (!lifecycleConfirm.event || !lifecycleConfirm.action) return;
    const latestEvent =
      events.find((item) => item._id === lifecycleConfirm.event?._id) ||
      lifecycleConfirm.event;
    const result = await runEventMutation(
      latestEvent,
      lifecycleConfirm.action,
      lifecycleConfirm.payload,
    );
    if (result.ok) {
      setLifecycleConfirm({
        isOpen: false,
        event: null,
        action: null,
        spec: null,
        errorMsg: null,
      });
    } else {
      setLifecycleConfirm((prev) => ({
        ...prev,
        errorMsg: result.error || "Failed to update event",
      }));
    }
  }

  async function handleDeleteEvent(id?: string, name?: string) {
    if (!id) return;
    if (!confirm(`Are you sure you want to delete "${name}"?`)) return;
    const res = await fetch(`/api/admin/events/${id}`, { method: "DELETE" });
    if (res.ok) {
      await invalidateEventMutationQueries(queryClient);
    } else {
      const body = await res.json();
      alert(body.error || "Failed to delete event");
    }
  }

  async function createMember(e: React.FormEvent): Promise<boolean> {
    e.preventDefault();
    setMsg("");
    setNewPin(null);
    setIsCreatingMember(true);
    try {
      const res = await fetch("/api/admin/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(memberForm),
      });
      const body = await res.json();
      if (res.ok) {
        setMemberForm({ name: "", code: "", password: "" });
        setNewPin({ code: body.code, pin: body.pin });
        queryClient.invalidateQueries({ queryKey: ["admin-members"] });
        return true;
      }
      setMsg(body.error || "Failed to create member");
      return false;
    } catch {
      setMsg("Network error while creating member");
      return false;
    } finally {
      setIsCreatingMember(false);
    }
  }

  function openEditMember(m: Member) {
    setEditMemberName(m.name);
    setEditMemberModal({ isOpen: true, member: m });
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    if (!editMemberModal.member?._id) return;
    const res = await fetch(
      `/api/admin/members/${editMemberModal.member._id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editMemberName }),
      },
    );
    if (res.ok) {
      setEditMemberModal({ isOpen: false, member: null });
      queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    } else {
      const body = await res.json();
      alert(body.error || "Failed to update member");
    }
  }

  async function handleResetPin(m: Member) {
    if (!m._id) return;
    if (!confirm(`Generate a new PIN for ${m.name} (${m.code})?`)) return;
    const res = await fetch(`/api/admin/members/${m._id}/reset-pin`, {
      method: "POST",
    });
    const body = await res.json();
    if (res.ok) {
      setResetPinResult({ name: m.name, code: m.code, pin: body.pin });
    } else {
      alert(body.error || "Failed to reset PIN");
    }
  }

  async function handleDeleteMember(m: Member) {
    if (!m._id) return;
    if (
      !confirm(
        `Are you sure you want to remove ${m.name} (${m.code}) from PR members?`,
      )
    )
      return;
    const res = await fetch(`/api/admin/members/${m._id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    } else {
      const body = await res.json();
      alert(body.error || "Failed to delete member");
    }
  }

  function openSettingsModal() {
    setSettingsForm({
      name: club?.name ?? "",
      currentPassword: "",
      newPassword: "",
    });
    setSettingsMsg(null);
    setShowSettingsModal(true);
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettingsMsg(null);

    if (settingsForm.newPassword && !settingsForm.currentPassword) {
      setSettingsMsg({
        type: "error",
        text: "Current password is required to set a new password.",
      });
      return;
    }

    const payload: Record<string, string> = {};
    if (settingsForm.name.trim()) payload.name = settingsForm.name.trim();
    if (settingsForm.newPassword) {
      payload.currentPassword = settingsForm.currentPassword;
      payload.newPassword = settingsForm.newPassword;
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/admin/club/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (res.ok) {
        setSettingsMsg({
          type: "success",
          text: "Profile updated successfully.",
        });
        queryClient.invalidateQueries({ queryKey: ["admin-club"] });
        queryClient.invalidateQueries({ queryKey: ["clubs-directory"] });
        setTimeout(() => setShowSettingsModal(false), 1500);
      } else {
        setSettingsMsg({
          type: "error",
          text: body.error || "Failed to save changes.",
        });
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCopyMemberLink(code: string, link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedMemberCode(code);
      setTimeout(() => setCopiedMemberCode(null), 2500);
    } catch (err) {
      console.error("Failed to copy link:", err);
    }
  }

  return {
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
    lifecycleConfirm: {
      ...lifecycleConfirm,
      event: lifecycleConfirm.event?._id
        ? events.find((item) => item._id === lifecycleConfirm.event?._id) ||
          lifecycleConfirm.event
        : lifecycleConfirm.event,
    },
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
    siteUrl: SITE_URL,
  };
}
