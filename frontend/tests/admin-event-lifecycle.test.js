/**
 * frontend/tests/admin-event-lifecycle.test.js
 *
 * Tests for Phase 1 Admin Event Lifecycle & Waitlist Management UI logic:
 * 1. Status badges and server-authoritative registration-state indicators
 * 2. Available lifecycle actions and exact backend BFF endpoint/payload mapping
 * 3. Confirmation dialog specs & warnings when disabling waitlist with waitlisted entries
 * 4. Optimistic state, stale query cancellation, error rollback, and query invalidation
 * 5. Static wiring and BFF auth boundary checks
 *
 * Run: node tests/admin-event-lifecycle.test.js
 */

"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const {
  EVENT_MUTATION_QUERY_KEYS,
  getAdminEventStateDisplay,
  getAvailableLifecycleActions,
  buildEventMutationRequest,
  getWaitlistDisableWarning,
  getEventActionConfirmationSpec,
  applyOptimisticEventMutation,
  executeAdminEventMutation,
} = require("../lib/admin-event-lifecycle.js");

let passed = 0;
let failed = 0;

function check(condition, label) {
  if (condition) {
    console.log(`  ✔ ${label}`);
    passed++;
  } else {
    console.error(`  ✘ ${label}`);
    failed++;
  }
}

function createMockQueryClient(initialEvents) {
  const store = new Map([[JSON.stringify(["admin-events"]), initialEvents]]);
  const cancelledKeys = [];
  const invalidatedKeys = [];

  return {
    cancelledKeys,
    invalidatedKeys,
    getQueryData(key) {
      return store.get(JSON.stringify(key));
    },
    async cancelQueries({ queryKey }) {
      cancelledKeys.push(queryKey);
    },
    setQueryData(key, updater) {
      const k = JSON.stringify(key);
      const next =
        typeof updater === "function" ? updater(store.get(k)) : updater;
      store.set(k, next);
    },
    async invalidateQueries({ queryKey }) {
      invalidatedKeys.push(queryKey);
    },
  };
}

async function runTests() {
  console.log("\n=== RUNNING ADMIN EVENT LIFECYCLE & WAITLIST TESTS ===");

  // 1. Status badges & server-authoritative registration-state indicators
  console.log("\n[Test 1] Status badges and registration-state indicators");
  {
    const futureDate = new Date(Date.now() + 7 * 86400_000).toISOString();

    const openState = getAdminEventStateDisplay({
      name: "Hackathon",
      slug: "hackathon",
      status: "open",
      registrationStatus: "open",
      waitlistEnabled: true,
      waitlistedCount: 0,
      date: futureDate,
    });
    check(
      openState.lifecycleStatus === "open",
      "Resolves open lifecycle status",
    );
    check(openState.lifecycleBadge.label === "Open", "Displays Open badge");
    check(
      openState.registrationStateBadge.label === "Accepting Registrations",
      "Displays Accepting Registrations state",
    );
    check(
      openState.waitlistBadge.label === "Waitlist Enabled",
      "Displays Waitlist Enabled",
    );

    const expiredOpenState = getAdminEventStateDisplay({
      name: "Expired Open",
      slug: "expired-open",
      status: "open",
      registrationStatus: "expired",
      waitlistEnabled: false,
      waitlistedCount: 2,
      date: null,
    });
    check(
      expiredOpenState.lifecycleBadge.label === "Open",
      "Keeps raw lifecycle status Open",
    );
    check(
      expiredOpenState.registrationStateBadge.label === "Date Passed / Missing",
      "Honors server registrationStatus='expired' without client divergence",
    );
    check(
      expiredOpenState.waitlistBadge.label === "Waitlist Disabled",
      "Displays Waitlist Disabled when waitlistEnabled=false",
    );
    check(
      expiredOpenState.waitlistedCount === 2,
      "Preserves waitlistedCount=2",
    );

    const fullState = getAdminEventStateDisplay({
      name: "Full Summit",
      slug: "full-summit",
      status: "open",
      registrationStatus: "full",
    });
    check(
      fullState.registrationStateBadge.label === "Capacity Full",
      "Displays Capacity Full",
    );

    const draftState = getAdminEventStateDisplay({
      name: "Draft Event",
      slug: "draft-event",
      status: "draft",
      registrationStatus: "draft",
    });
    check(draftState.lifecycleBadge.label === "Draft", "Displays Draft badge");
    check(
      draftState.registrationStateBadge.label === "Hidden (Draft)",
      "Displays Hidden (Draft)",
    );

    const closedState = getAdminEventStateDisplay({
      name: "Closed Event",
      slug: "closed-event",
      status: "closed",
      registrationStatus: "closed",
    });
    check(
      closedState.lifecycleBadge.label === "Closed",
      "Displays Closed badge",
    );
    check(
      closedState.registrationStateBadge.label === "Registrations Closed",
      "Displays Registrations Closed",
    );

    const completedState = getAdminEventStateDisplay({
      name: "Done Event",
      slug: "done-event",
      status: "completed",
      registrationStatus: "completed",
    });
    check(
      completedState.lifecycleBadge.label === "Completed",
      "Displays Completed badge",
    );
    check(
      completedState.registrationStateBadge.label === "Event Concluded",
      "Displays Event Concluded",
    );

    const syncingState = getAdminEventStateDisplay({
      name: "Optimistic Open",
      slug: "opt-open",
      status: "open",
      registrationStatus: undefined,
    });
    check(
      syncingState.registrationStateBadge.label === "Syncing State…",
      "Shows Syncing State while awaiting authoritative registrationStatus after reopen",
    );
  }

  // 2. Lifecycle actions & BFF route contracts
  console.log(
    "\n[Test 2] Available lifecycle actions & BFF endpoint contracts",
  );
  {
    const draftActions = getAvailableLifecycleActions({ status: "draft" }).map(
      (a) => a.action,
    );
    check(
      draftActions.includes("publish") &&
        draftActions.includes("close") &&
        draftActions.includes("complete"),
      "Draft exposes publish, close, and complete",
    );

    const openActions = getAvailableLifecycleActions({ status: "open" }).map(
      (a) => a.action,
    );
    check(
      openActions.includes("close") &&
        openActions.includes("complete") &&
        openActions.includes("draft"),
      "Open exposes close, complete, and draft",
    );

    const closedActions = getAvailableLifecycleActions({
      status: "closed",
    }).map((a) => a.action);
    check(
      closedActions.includes("reopen") &&
        closedActions.includes("complete") &&
        closedActions.includes("draft"),
      "Closed exposes reopen, complete, and draft",
    );

    const completedActions = getAvailableLifecycleActions({
      status: "completed",
    }).map((a) => a.action);
    check(
      completedActions.includes("reopen") &&
        completedActions.includes("close") &&
        completedActions.includes("draft"),
      "Completed exposes reopen, close, and draft",
    );

    const reqPublish = buildEventMutationRequest("evt_1", "publish");
    check(
      reqPublish.url === "/api/admin/events/evt_1/status" &&
        reqPublish.init.method === "PATCH" &&
        JSON.parse(reqPublish.init.body).status === "open",
      "Publish calls PATCH /api/admin/events/:id/status with { status: 'open' }",
    );

    const reqDraft = buildEventMutationRequest("evt_1", "draft");
    check(
      reqDraft.url === "/api/admin/events/evt_1/status" &&
        reqDraft.init.method === "PATCH" &&
        JSON.parse(reqDraft.init.body).status === "draft",
      "Move to draft calls PATCH /api/admin/events/:id/status with { status: 'draft' }",
    );

    const reqClose = buildEventMutationRequest("evt_1", "close");
    check(
      reqClose.url === "/api/admin/events/evt_1/close" &&
        reqClose.init.method === "POST",
      "Close calls POST /api/admin/events/:id/close",
    );

    const reqComplete = buildEventMutationRequest("evt_1", "complete");
    check(
      reqComplete.url === "/api/admin/events/evt_1/complete" &&
        reqComplete.init.method === "POST",
      "Complete calls POST /api/admin/events/:id/complete",
    );

    const reqReopen = buildEventMutationRequest("evt_1", "reopen");
    check(
      reqReopen.url === "/api/admin/events/evt_1/reopen" &&
        reqReopen.init.method === "POST",
      "Reopen calls POST /api/admin/events/:id/reopen",
    );

    const reqWaitlist = buildEventMutationRequest("evt_1", "toggle_waitlist", {
      waitlistEnabled: false,
    });
    check(
      reqWaitlist.url === "/api/admin/events/evt_1" &&
        reqWaitlist.init.method === "PUT" &&
        JSON.parse(reqWaitlist.init.body).waitlistEnabled === false,
      "Toggle waitlist calls PUT /api/admin/events/:id with { waitlistEnabled }",
    );
  }

  // 3. Confirmation dialogs & waitlist warnings
  console.log("\n[Test 3] Confirmation dialogs & waitlisted-count warnings");
  {
    const closeSpec = getEventActionConfirmationSpec(
      { name: "AI Conf", waitlistedCount: 4, status: "open" },
      "close",
    );
    check(
      closeSpec.requiresConfirmation === true,
      "Close requires confirmation",
    );
    check(
      closeSpec.warnings.some((w) => w.includes("4 waitlisted")),
      "Close warns about existing waitlisted entries",
    );

    const completeSpec = getEventActionConfirmationSpec(
      { name: "AI Conf", waitlistedCount: 2, status: "open" },
      "complete",
    );
    check(
      completeSpec.requiresConfirmation === true,
      "Complete requires confirmation",
    );
    check(completeSpec.severity === "danger", "Complete uses danger severity");

    const draftSpec = getEventActionConfirmationSpec(
      {
        name: "AI Conf",
        approvedCount: 10,
        waitlistedCount: 1,
        status: "open",
      },
      "draft",
    );
    check(
      draftSpec.requiresConfirmation === true,
      "Move to draft requires confirmation",
    );

    const reopenPastSpec = getEventActionConfirmationSpec(
      { name: "Past Conf", status: "closed", date: "2020-01-01T00:00:00.000Z" },
      "reopen",
    );
    check(
      reopenPastSpec.requiresConfirmation === true,
      "Reopen requires confirmation",
    );
    check(
      reopenPastSpec.warnings.some((w) => w.includes("missing or in the past")),
      "Reopen warns when event date is missing or past",
    );

    const disableWaitlistWithEntries = getEventActionConfirmationSpec(
      { name: "AI Conf", waitlistedCount: 3, waitlistEnabled: true },
      "toggle_waitlist",
      { waitlistEnabled: false },
    );
    check(
      disableWaitlistWithEntries.requiresConfirmation === true,
      "Disabling waitlist with waitlisted entries requires confirmation",
    );
    check(
      disableWaitlistWithEntries.warnings.some((w) =>
        w.includes("3 participants are currently waitlisted"),
      ),
      "Disabling waitlist shows explicit warning with existing waitlisted count",
    );

    const disableWaitlistEmpty = getEventActionConfirmationSpec(
      { name: "AI Conf", waitlistedCount: 0, waitlistEnabled: true },
      "toggle_waitlist",
      { waitlistEnabled: false },
    );
    check(
      disableWaitlistEmpty.requiresConfirmation === false,
      "Disabling waitlist with 0 waitlisted entries does not force modal",
    );

    check(
      getWaitlistDisableWarning(0) === null,
      "getWaitlistDisableWarning returns null when waitlistedCount is 0",
    );
    check(
      String(getWaitlistDisableWarning(1)).includes(
        "1 participant is currently waitlisted",
      ),
      "getWaitlistDisableWarning formats singular warning cleanly",
    );
  }

  // 4. Optimistic updates, rollback, stale cancellation, and query invalidation
  console.log(
    "\n[Test 4] Optimistic state, error rollback & query invalidation",
  );
  {
    const initialEvents = [
      {
        _id: "evt_1",
        name: "Code Sprint",
        slug: "code-sprint",
        status: "open",
        registrationStatus: "open",
        waitlistEnabled: true,
        waitlistedCount: 2,
      },
    ];

    // 4a. Optimistic transform checks
    const optClosed = applyOptimisticEventMutation(
      initialEvents,
      "evt_1",
      "close",
    );
    check(
      optClosed[0].status === "closed",
      "Optimistically updates status to closed",
    );
    check(
      optClosed[0].registrationStatus === undefined,
      "Clears stale registrationStatus during optimistic status transition",
    );

    const optWaitlist = applyOptimisticEventMutation(
      initialEvents,
      "evt_1",
      "toggle_waitlist",
      { waitlistEnabled: false },
    );
    check(
      optWaitlist[0].waitlistEnabled === false,
      "Optimistically updates waitlistEnabled",
    );

    // 4b. Successful mutation cancels stale query, calls API, and invalidates all dashboard & catalog keys
    const qcSuccess = createMockQueryClient(initialEvents);
    let sawOptimisticStateBeforeResolve = false;
    const resSuccess = await executeAdminEventMutation({
      queryClient: qcSuccess,
      event: initialEvents[0],
      action: "close",
      fetchImpl: async () => {
        const cached = qcSuccess.getQueryData(["admin-events"]);
        sawOptimisticStateBeforeResolve = cached[0].status === "closed";
        return {
          ok: true,
          json: async () => ({
            ok: true,
            event: { ...initialEvents[0], status: "closed" },
          }),
        };
      },
    });
    check(resSuccess.ok === true, "Successful mutation resolves ok=true");
    check(
      sawOptimisticStateBeforeResolve,
      "Applies optimistic state before network response returns",
    );
    check(
      qcSuccess.cancelledKeys.some((k) => k[0] === "admin-events"),
      "Cancels in-flight admin-events queries before optimistic update",
    );
    const invalidatedJoined = qcSuccess.invalidatedKeys.map((k) => k[0]);
    for (const expectedKey of EVENT_MUTATION_QUERY_KEYS.map((k) => k[0])) {
      check(
        invalidatedJoined.includes(expectedKey),
        `Invalidates queryKey ["${expectedKey}"]`,
      );
    }

    // 4c. Server error rolls back optimistic cache and skips success invalidation
    const qcError = createMockQueryClient(initialEvents);
    const resError = await executeAdminEventMutation({
      queryClient: qcError,
      event: initialEvents[0],
      action: "complete",
      fetchImpl: async () => ({
        ok: false,
        status: 409,
        json: async () => ({ error: "Cannot complete event right now" }),
      }),
    });
    check(resError.ok === false, "Failed mutation resolves ok=false");
    check(
      resError.error === "Cannot complete event right now",
      "Surfaces backend error message",
    );
    check(
      qcError.getQueryData(["admin-events"])[0].status === "open",
      "Rolls back optimistic cache on server error",
    );
    check(
      qcError.invalidatedKeys.length === 0,
      "Does not invalidate queries on rolled-back failure",
    );

    // 4d. Network failure rolls back cache
    const qcNetworkFail = createMockQueryClient(initialEvents);
    const resNet = await executeAdminEventMutation({
      queryClient: qcNetworkFail,
      event: initialEvents[0],
      action: "toggle_waitlist",
      payload: { waitlistEnabled: false },
      fetchImpl: async () => {
        throw new Error("ECONNRESET");
      },
    });
    check(resNet.ok === false, "Network exception resolves ok=false");
    check(
      qcNetworkFail.getQueryData(["admin-events"])[0].waitlistEnabled === true,
      "Rolls back waitlistEnabled on network error",
    );
  }

  // 5. Static wiring & auth boundary check
  console.log("\n[Test 5] Static BFF proxy & UI wiring verification");
  {
    const proxyFiles = [
      ["status/route.ts", "PATCH", "/status"],
      ["close/route.ts", "POST", "/close"],
      ["complete/route.ts", "POST", "/complete"],
      ["reopen/route.ts", "POST", "/reopen"],
    ];

    for (const [relPath, method, suffix] of proxyFiles) {
      const fullPath = path.join(
        __dirname,
        "../app/api/admin/events/[id]",
        relPath,
      );
      const exists = fs.existsSync(fullPath);
      check(exists, `BFF proxy exists: /api/admin/events/[id]/${relPath}`);
      if (exists) {
        const src = fs.readFileSync(fullPath, "utf8");
        check(
          src.includes("ADMIN_SESSION_COOKIE") &&
            src.includes("getSessionToken") &&
            src.includes("proxyBackendRequest") &&
            src.includes(`method: "${method}"`) &&
            src.includes(suffix) &&
            src.includes("revalidateCatalog: true"),
          `${relPath} enforces admin session auth, method ${method}, and catalog revalidation`,
        );
      }
    }

    const panelSrc = fs.readFileSync(
      path.join(__dirname, "../features/admin-dashboard/AdminEventsPanel.tsx"),
      "utf8",
    );
    check(
      panelSrc.includes('role="switch"') &&
        panelSrc.includes("onLifecycleAction") &&
        panelSrc.includes("onToggleWaitlist") &&
        panelSrc.includes("getAdminEventStateDisplay") &&
        panelSrc.includes("getAvailableLifecycleActions"),
      "AdminEventsPanel renders waitlist switch, badges, and lifecycle controls",
    );
    check(
      panelSrc.includes("onOpenDuplicateEvent(e)") &&
        panelSrc.includes("postCreateFeedback.eventPageUrl") &&
        panelSrc.includes("postCreateFeedback.registrationUrl") &&
        panelSrc.includes("Copy") &&
        panelSrc.includes("View public page") &&
        panelSrc.includes("grid-cols-2"),
      "AdminEventsPanel exposes duplicate, share links, and responsive row actions",
    );

    const createModalSrc = fs.readFileSync(
      path.join(
        __dirname,
        "../features/admin-dashboard/modals/CreateEventModal.tsx",
      ),
      "utf8",
    );
    check(
      createModalSrc.includes("Save as Draft") &&
        createModalSrc.includes("Publish Event") &&
        createModalSrc.includes('value="draft"') &&
        createModalSrc.includes('value="open"') &&
        createModalSrc.includes("disabled={isSubmitting}"),
      "CreateEventModal separates draft and publish actions with shared submission protection",
    );

    const modalSrc = fs.readFileSync(
      path.join(
        __dirname,
        "../features/admin-dashboard/modals/EventLifecycleConfirmModal.tsx",
      ),
      "utf8",
    );
    check(
      modalSrc.includes("AdminModalFrame") &&
        modalSrc.includes("spec.warnings") &&
        modalSrc.includes("isSubmitting"),
      "EventLifecycleConfirmModal renders warnings, loading state, and dialog frame",
    );

    const editModalSrc = fs.readFileSync(
      path.join(
        __dirname,
        "../features/admin-dashboard/modals/EditEventModal.tsx",
      ),
      "utf8",
    );
    check(
      editModalSrc.includes("getWaitlistDisableWarning") &&
        editModalSrc.includes("editEventForm.status") &&
        editModalSrc.includes("editEventForm.waitlistEnabled"),
      "EditEventModal includes status, waitlist toggle, and waitlisted-count warning",
    );

    const dashboardSrc = fs.readFileSync(
      path.join(
        __dirname,
        "../features/admin-dashboard/AdminDashboardPage.tsx",
      ),
      "utf8",
    );
    check(
      dashboardSrc.includes("EventLifecycleConfirmModal") &&
        dashboardSrc.includes("requestLifecycleAction") &&
        dashboardSrc.includes("requestWaitlistToggle") &&
        dashboardSrc.includes("openDuplicateEvent") &&
        dashboardSrc.includes("postCreateFeedback"),
      "AdminDashboardPage wires EventLifecycleConfirmModal and event handlers",
    );
  }

  console.log("\n========================================================");
  if (failed > 0) {
    console.error(`❌ ${failed} test(s) failed, ${passed} passed`);
    process.exit(1);
  } else {
    console.log(`✅ ALL ${passed} ADMIN EVENT LIFECYCLE TESTS PASSED`);
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
