/**
 * Pure domain & state helper for Admin Event Lifecycle and Waitlist Management.
 * Kept framework-agnostic so both Admin Dashboard React modules and Node unit tests can execute it.
 */

const VALID_LIFECYCLE_STATUSES = ["draft", "open", "closed", "completed"];

const EVENT_MUTATION_QUERY_KEYS = [
  ["admin-events"],
  ["admin-stats"],
  ["events-directory"],
  ["clubs-directory"],
  ["club-events"],
  ["public-event-detail"],
  ["pr-events"],
  ["pr-queue"],
  ["admin-pending-count"],
];

const LIFECYCLE_BADGE_MAP = {
  open: {
    label: "Open",
    tone: "emerald",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700",
  },
  draft: {
    label: "Draft",
    tone: "zinc",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-700",
  },
  closed: {
    label: "Closed",
    tone: "amber",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-800",
  },
  completed: {
    label: "Completed",
    tone: "indigo",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-indigo-700",
  },
};

const REGISTRATION_STATE_BADGE_MAP = {
  open: {
    label: "Accepting Registrations",
    tone: "emerald",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-emerald-200/80 bg-emerald-50/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700",
    detail: "Visible in public catalog and open for signups.",
  },
  opening_soon: {
    label: "Opening Soon",
    tone: "amber",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800",
    detail: "Visible in the public catalog; registration opens at the configured time.",
  },
  full: {
    label: "Capacity Full",
    tone: "rose",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-700",
    detail: "All seats are filled.",
  },
  expired: {
    label: "Date Passed / Missing",
    tone: "amber",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800",
    detail: "Server blocks public registration until a future date is set.",
  },
  closed: {
    label: "Registrations Closed",
    tone: "amber",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800",
    detail: "Hidden from public catalog; new registrations rejected.",
  },
  completed: {
    label: "Event Concluded",
    tone: "indigo",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-700",
    detail: "Marked as completed; hidden from public catalog.",
  },
  draft: {
    label: "Hidden (Draft)",
    tone: "zinc",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-100/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600",
    detail: "Not published to public catalog or registration forms.",
  },
  syncing: {
    label: "Syncing State…",
    tone: "zinc",
    badgeClass:
      "inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500",
    detail: "Waiting for authoritative server state.",
  },
};

function normalizeLifecycleStatus(rawStatus) {
  const norm = typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : "";
  return VALID_LIFECYCLE_STATUSES.includes(norm) ? norm : "open";
}

function isDateMissingOrPast(rawDate, now = new Date()) {
  if (!rawDate) return true;
  const parsed = rawDate instanceof Date ? rawDate : new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return true;
  return parsed.getTime() <= now.getTime();
}

/**
 * Resolves display metadata for an event's lifecycle status, server-authoritative
 * registration state, and waitlist configuration.
 */
function getAdminEventStateDisplay(event) {
  const lifecycleStatus = normalizeLifecycleStatus(event?.status);
  const lifecycleBadge = LIFECYCLE_BADGE_MAP[lifecycleStatus];

  const serverRegStatus =
    typeof event?.registrationStatus === "string"
      ? event.registrationStatus.trim().toLowerCase()
      : "";
  const effectiveRegistrationStatus = REGISTRATION_STATE_BADGE_MAP[serverRegStatus]
    ? serverRegStatus
    : lifecycleStatus === "open"
      ? "syncing"
      : lifecycleStatus;

  const registrationStateBadge =
    REGISTRATION_STATE_BADGE_MAP[effectiveRegistrationStatus] ||
    REGISTRATION_STATE_BADGE_MAP.syncing;

  const waitlistEnabled = event?.waitlistEnabled !== false;
  const waitlistedCount = Math.max(0, Number(event?.waitlistedCount ?? 0) || 0);

  const waitlistBadge = waitlistEnabled
    ? {
        label: "Waitlist Enabled",
        tone: "purple",
        badgeClass:
          "inline-flex items-center gap-1 rounded border border-purple-200 bg-purple-50/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-purple-700",
      }
    : {
        label: "Waitlist Disabled",
        tone: "zinc",
        badgeClass:
          "inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600",
      };

  return {
    lifecycleStatus,
    lifecycleBadge,
    registrationStatus: effectiveRegistrationStatus,
    registrationStateBadge,
    waitlistEnabled,
    waitlistedCount,
    waitlistBadge,
  };
}

/**
 * Returns the backend-supported lifecycle actions available from the event's current status.
 */
function getAvailableLifecycleActions(event) {
  const status = normalizeLifecycleStatus(event?.status);

  if (status === "draft") {
    return [
      { action: "publish", label: "Publish Event", shortLabel: "Publish", tone: "brand" },
      { action: "close", label: "Close Registration", shortLabel: "Close", tone: "amber" },
      { action: "complete", label: "Mark Completed", shortLabel: "Complete", tone: "indigo" },
    ];
  }

  if (status === "open") {
    return [
      { action: "close", label: "Close Registration", shortLabel: "Close", tone: "amber" },
      { action: "complete", label: "Mark Completed", shortLabel: "Complete", tone: "indigo" },
      { action: "draft", label: "Move to Draft", shortLabel: "Draft", tone: "neutral" },
    ];
  }

  if (status === "closed") {
    return [
      { action: "reopen", label: "Reopen Registration", shortLabel: "Reopen", tone: "emerald" },
      { action: "complete", label: "Mark Completed", shortLabel: "Complete", tone: "indigo" },
      { action: "draft", label: "Move to Draft", shortLabel: "Draft", tone: "neutral" },
    ];
  }

  // completed
  return [
    { action: "reopen", label: "Reopen Registration", shortLabel: "Reopen", tone: "emerald" },
    { action: "close", label: "Close Registration", shortLabel: "Close", tone: "amber" },
    { action: "draft", label: "Move to Draft", shortLabel: "Draft", tone: "neutral" },
  ];
}

/**
 * Builds the exact Next.js BFF API request matching backend/routes/events.js.
 */
function buildEventMutationRequest(eventId, action, payload = {}) {
  const encodedId = encodeURIComponent(String(eventId));

  switch (action) {
    case "publish":
      return {
        url: `/api/admin/events/${encodedId}/status`,
        init: {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "open" }),
        },
      };
    case "draft":
      return {
        url: `/api/admin/events/${encodedId}/status`,
        init: {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "draft" }),
        },
      };
    case "close":
      return {
        url: `/api/admin/events/${encodedId}/close`,
        init: { method: "POST" },
      };
    case "complete":
      return {
        url: `/api/admin/events/${encodedId}/complete`,
        init: { method: "POST" },
      };
    case "reopen":
      return {
        url: `/api/admin/events/${encodedId}/reopen`,
        init: { method: "POST" },
      };
    case "toggle_waitlist":
      return {
        url: `/api/admin/events/${encodedId}`,
        init: {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ waitlistEnabled: Boolean(payload.waitlistEnabled) }),
        },
      };
    default:
      throw new Error(`Unsupported event lifecycle action: ${action}`);
  }
}

/**
 * Shared warning text when disabling a waitlist that already has waitlisted registrations.
 */
function getWaitlistDisableWarning(waitlistedCount) {
  const count = Math.max(0, Number(waitlistedCount ?? 0) || 0);
  if (count <= 0) return null;
  return `Warning: ${count} participant${count === 1 ? " is" : "s are"} currently waitlisted. Existing waitlisted registrations stay in the queue, but new waitlist signups will be blocked when full.`;
}

/**
 * Computes whether an action requires confirmation and generates warnings/dialog copy.
 */
function getEventActionConfirmationSpec(event, action, payload = {}) {
  const name = event?.name || "this event";
  const waitlistedCount = Math.max(0, Number(event?.waitlistedCount ?? 0) || 0);
  const approvedCount = Math.max(0, Number(event?.approvedCount ?? 0) || 0);
  const capacity =
    event?.capacity !== null && event?.capacity !== undefined
      ? Number(event.capacity)
      : null;
  const expiredOrUndated = isDateMissingOrPast(event?.date);

  if (action === "toggle_waitlist") {
    const nextEnabled = Boolean(payload.waitlistEnabled);
    if (nextEnabled || waitlistedCount === 0) {
      return {
        requiresConfirmation: false,
        action,
        title: nextEnabled ? `Enable waitlist for "${name}"?` : `Disable waitlist for "${name}"?`,
        description: "",
        confirmLabel: nextEnabled ? "Enable Waitlist" : "Disable Waitlist",
        severity: "info",
        warnings: [],
      };
    }

    const warning = getWaitlistDisableWarning(waitlistedCount);
    return {
      requiresConfirmation: true,
      action,
      title: `Disable waitlist for "${name}"?`,
      description:
        "Participants will no longer be able to join the waitlist once capacity is reached.",
      confirmLabel: "Disable Waitlist",
      severity: "warning",
      warnings: warning ? [warning] : [],
    };
  }

  if (action === "close") {
    const warnings = [];
    if (waitlistedCount > 0) {
      warnings.push(
        `${waitlistedCount} waitlisted registration${waitlistedCount === 1 ? "" : "s"} currently exist. Automatic waitlist promotions pause while an event is closed.`,
      );
    }
    return {
      requiresConfirmation: true,
      action,
      title: `Close registrations for "${name}"?`,
      description:
        "Public registrations will be rejected immediately and the event will be hidden from public listings.",
      confirmLabel: "Close Registration",
      severity: "warning",
      warnings,
    };
  }

  if (action === "complete") {
    const warnings = [];
    if (waitlistedCount > 0) {
      warnings.push(
        `${waitlistedCount} participant${waitlistedCount === 1 ? " remains" : "s remain"} on the waitlist and will not be promoted once marked completed.`,
      );
    }
    return {
      requiresConfirmation: true,
      action,
      title: `Mark "${name}" as completed?`,
      description:
        "Marks the event as concluded, removes it from the public catalog, and stops new registrations.",
      confirmLabel: "Mark Completed",
      severity: "danger",
      warnings,
    };
  }

  if (action === "draft") {
    const warnings = [];
    if (approvedCount > 0 || waitlistedCount > 0) {
      warnings.push(
        `Existing records (${approvedCount} approved, ${waitlistedCount} waitlisted) are preserved, but the public event page and registration form will return unavailable.`,
      );
    }
    return {
      requiresConfirmation: true,
      action,
      title: `Move "${name}" to draft?`,
      description:
        "Unpublishes this event from the public directory and blocks public registration submissions.",
      confirmLabel: "Move to Draft",
      severity: "warning",
      warnings,
    };
  }

  if (action === "reopen") {
    const warnings = [];
    if (expiredOrUndated) {
      warnings.push(
        "This event's date is missing or in the past. The server will continue blocking public registrations as expired until you update the event date to a future date.",
      );
    }
    if (capacity !== null && approvedCount >= capacity) {
      warnings.push(
        `Capacity is currently full (${approvedCount}/${capacity}). ${
          event?.waitlistEnabled !== false
            ? "New signups will route to the waitlist."
            : "Waitlist is disabled, so new signups will be blocked until seats open."
        }`,
      );
    }
    return {
      requiresConfirmation: true,
      action,
      title: `Reopen registrations for "${name}"?`,
      description: "Restores the event lifecycle status to open.",
      confirmLabel: "Reopen Registration",
      severity: "info",
      warnings,
    };
  }

  if (action === "publish") {
    const warnings = [];
    if (expiredOrUndated) {
      warnings.push(
        "This draft does not have a future date set. Public registration will remain blocked by the server until a future date is configured.",
      );
    }
    return {
      requiresConfirmation: true,
      action,
      title: `Publish "${name}"?`,
      description:
        "Transitions the event from draft to open so participants can view and register for it.",
      confirmLabel: "Publish Event",
      severity: "info",
      warnings,
    };
  }

  throw new Error(`Unsupported event lifecycle action: ${action}`);
}

/**
 * Applies a minimal optimistic update to cached admin events without fabricating
 * server-derived fields like registrationStatus.
 */
function applyOptimisticEventMutation(events, eventId, action, payload = {}) {
  if (!Array.isArray(events)) return events;

  return events.map((ev) => {
    if (!ev || String(ev._id) !== String(eventId)) {
      return ev;
    }

    if (action === "toggle_waitlist") {
      return {
        ...ev,
        waitlistEnabled: Boolean(payload.waitlistEnabled),
      };
    }

    const nextStatusMap = {
      publish: "open",
      reopen: "open",
      close: "closed",
      complete: "completed",
      draft: "draft",
    };
    const nextStatus = nextStatusMap[action];
    if (!nextStatus) return ev;

    return {
      ...ev,
      status: nextStatus,
      registrationStatus: undefined,
    };
  });
}

function buildSuccessMessage(eventName, action, payload = {}) {
  const label = eventName || "Event";
  switch (action) {
    case "publish":
      return `"${label}" published and set to open.`;
    case "reopen":
      return `"${label}" reopened.`;
    case "close":
      return `Registrations closed for "${label}".`;
    case "complete":
      return `"${label}" marked as completed.`;
    case "draft":
      return `"${label}" moved to draft.`;
    case "toggle_waitlist":
      return payload.waitlistEnabled
        ? `Waitlist enabled for "${label}".`
        : `Waitlist disabled for "${label}".`;
    default:
      return `"${label}" updated.`;
  }
}

/**
 * Invalidates all dashboard & public catalog React Query keys affected by event changes.
 */
function invalidateEventMutationQueries(queryClient) {
  if (!queryClient || typeof queryClient.invalidateQueries !== "function") {
    return Promise.resolve();
  }
  return Promise.all(
    EVENT_MUTATION_QUERY_KEYS.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

/**
 * Executes an admin event lifecycle or waitlist mutation with:
 * - In-flight query cancellation (prevents stale response overwrite)
 * - Optimistic cache update + rollback on error
 * - Full React Query invalidation on settle
 * - Structured success/error feedback
 */
async function executeAdminEventMutation({
  queryClient,
  fetchImpl = globalThis.fetch,
  event,
  action,
  payload = {},
}) {
  if (!event || !event._id) {
    return {
      ok: false,
      error: "Event ID is required to perform this action.",
      message: null,
      event: null,
    };
  }

  const eventId = String(event._id);
  const request = buildEventMutationRequest(eventId, action, payload);

  if (queryClient && typeof queryClient.cancelQueries === "function") {
    await queryClient.cancelQueries({ queryKey: ["admin-events"] });
  }

  const previousEvents =
    queryClient && typeof queryClient.getQueryData === "function"
      ? queryClient.getQueryData(["admin-events"])
      : undefined;

  if (
    queryClient &&
    typeof queryClient.setQueryData === "function" &&
    Array.isArray(previousEvents)
  ) {
    queryClient.setQueryData(["admin-events"], (current) =>
      applyOptimisticEventMutation(current, eventId, action, payload),
    );
  }

  try {
    const res = await fetchImpl(request.url, request.init);
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (!res.ok) {
      if (
        queryClient &&
        typeof queryClient.setQueryData === "function" &&
        previousEvents !== undefined
      ) {
        queryClient.setQueryData(["admin-events"], previousEvents);
      }
      const errMsg =
        (body && typeof body.error === "string" && body.error) ||
        `Failed to update "${event.name || "event"}"`;
      return { ok: false, error: errMsg, message: null, event: null };
    }

    await invalidateEventMutationQueries(queryClient);

    return {
      ok: true,
      error: null,
      message: buildSuccessMessage(event.name, action, payload),
      event: body?.event || body || null,
    };
  } catch {
    if (
      queryClient &&
      typeof queryClient.setQueryData === "function" &&
      previousEvents !== undefined
    ) {
      queryClient.setQueryData(["admin-events"], previousEvents);
    }
    return {
      ok: false,
      error: `Network error while updating "${event.name || "event"}".`,
      message: null,
      event: null,
    };
  }
}

module.exports = {
  VALID_LIFECYCLE_STATUSES,
  EVENT_MUTATION_QUERY_KEYS,
  normalizeLifecycleStatus,
  getAdminEventStateDisplay,
  getAvailableLifecycleActions,
  buildEventMutationRequest,
  getWaitlistDisableWarning,
  getEventActionConfirmationSpec,
  applyOptimisticEventMutation,
  invalidateEventMutationQueries,
  executeAdminEventMutation,
};
