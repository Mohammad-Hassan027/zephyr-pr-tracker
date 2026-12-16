/**
 * frontend/tests/admin-notification-outbox.test.js
 *
 * Static wiring + behavior-contract checks for the Notification Delivery Outbox
 * admin dashboard tab.
 *
 * Run: node tests/admin-notification-outbox.test.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
let failed = 0;

function check(condition, label) {
  if (condition) {
    console.log(`  ? ${label}`);
    passed++;
  } else {
    console.error(`  ? ${label}`);
    failed++;
  }
}

function read(rel) {
  return fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
}

console.log("\n=== ADMIN NOTIFICATION OUTBOX (FRONTEND) ===");

// 1. Tab wiring
console.log("\n[Test 1] Admin tab/navigation wiring");
{
  const tabBar = read("features/admin-dashboard/AdminTabBar.tsx");
  const page = read("features/admin-dashboard/AdminDashboardPage.tsx");
  const stats = read("features/admin-dashboard/AdminStatsPanel.tsx");
  const hook = read("features/admin-dashboard/useAdminDashboard.ts");

  check(tabBar.includes('"notifications"'), "Tab bar includes notifications tab key");
  check(tabBar.includes("Notifications"), "Tab bar renders Notifications label");
  check(tabBar.includes("notificationAlertCount"), "Tab bar accepts notification alert count");
  check(tabBar.includes('aria-controls={dmin-panel-}') && tabBar.includes('notifications'), "Tab bar controls notifications panel id");

  check(page.includes('"notifications"'), "Dashboard VALID_TABS includes notifications");
  check(page.includes('activeTab === "notifications"'), "Dashboard renders notifications tab panel");
  check(page.includes("<NotificationOutboxPanel />"), "Dashboard mounts NotificationOutboxPanel on its own tab");
  check(page.includes('aria-labelledby="admin-tab-notifications"'), "Notifications panel has aria linkage");
  // ensure it's not inside payments tab as the only place (should be separate)
  const paymentsBlock = page.split('activeTab === "payments"')[1]?.split('activeTab === "notifications"')[0] || "";
  check(!paymentsBlock.includes("<NotificationOutboxPanel />"), "NotificationOutboxPanel is not rendered inside Payments tab");

  check(stats.includes("Notification Alerts"), "Stats panel shows notification alert KPI");
  check(stats.includes("notificationAlertCount"), "Stats panel accepts notification alert count");

  check(hook.includes("getAdminNotificationOutbox"), "Hook fetches outbox overview for alert count");
  check(hook.includes("notificationAlertCount"), "Hook exposes notificationAlertCount");
}

// 2. Panel behavior contract
console.log("\n[Test 2] NotificationOutboxPanel behavior contract");
{
  const panel = read("features/admin-dashboard/NotificationOutboxPanel.tsx");

  // reuse existing APIs/components
  check(panel.includes("getAdminNotificationOutbox"), "Uses existing outbox list API client");
  check(panel.includes("retryAdminNotificationOutboxItem"), "Uses existing retry API client");
  check(panel.includes("AdminModalFrame"), "Uses existing modal frame for details/confirm");

  // summary counts
  for (const key of ["pending", "processing", "sent", "failed", "dead_letter"]) {
    check(panel.includes(`counts.${key}`) || panel.includes(`${key}: 0`), `Shows ${key} count`);
  }

  // filters + pagination + refresh
  check(panel.includes("OUTBOX_STATUS_FILTERS"), "Defines status filters");
  check(panel.includes("setStatusFilter"), "Supports status filter changes");
  check(panel.includes("setPage"), "Supports pagination");
  check(panel.includes("pagination.hasNextPage"), "Renders next-page control");
  check(panel.includes("pagination.hasPrevPage"), "Renders previous-page control");
  check(panel.includes("refetch()"), "Supports manual refresh");

  // states
  check(panel.includes("Loading notification outbox"), "Has loading state");
  check(panel.includes("No notification outbox records match the selected filter."), "Has empty state");
  check(panel.includes("Failed to load notification outbox."), "Has error fallback");

  // responsive
  check(panel.includes("md:hidden"), "Has mobile card layout");
  check(panel.includes("hidden overflow-x-auto md:block"), "Has desktop table layout");

  // details modal safe fields
  check(panel.includes("Notification Details"), "Has details modal");
  check(panel.includes("detailsItem.lastErrorSafe"), "Details show sanitized error only");
  check(panel.includes("detailsItem.recipientMasked"), "Details show masked recipients only");
  check(panel.includes("Sensitive fields (email body, tokens, raw recipient addresses) are intentionally not exposed."), "Details modal states secrets/body are hidden");
  check(!panel.includes("item.payload"), "Does not render payload/body");
  check(!panel.includes("detailsItem.payload"), "Details do not render payload/body");
  check(!panel.includes("recipient.join"), "Does not render raw recipient field");

  // retry confirmation + authz/error handling via API
  check(panel.includes("Retry Notification Delivery"), "Has retry confirmation modal");
  check(panel.includes("Confirm Retry"), "Requires explicit retry confirmation");
  check(panel.includes("re-queue the notification for delivery"), "Retry copy explains existing outbox worker reuse");
  check(panel.includes("will not create a duplicate queue record") || panel.includes("not create a duplicate queue record"), "Retry copy states no duplicate queue");
  check(panel.includes("Manual retry from admin dashboard"), "Passes audit reason");
  check(panel.includes("retryingId === item.id"), "Disables retry while in-flight");
}

// 3. BFF proxy routes exist and are auth-scoped
console.log("\n[Test 3] BFF proxy routes (admin-session scoped)");
{
  const listRoute = read("app/api/admin/notifications/outbox/route.ts");
  const retryRoute = read("app/api/admin/notifications/outbox/[id]/retry/route.ts");

  check(listRoute.includes("ADMIN_SESSION_COOKIE"), "List route uses admin session cookie");
  check(listRoute.includes("/admin/notifications/outbox"), "List route proxies to backend outbox endpoint");
  check(listRoute.includes("getSessionToken"), "List route resolves session token");

  check(retryRoute.includes("ADMIN_SESSION_COOKIE"), "Retry route uses admin session cookie");
  check(retryRoute.includes("/admin/notifications/outbox/"), "Retry route proxies to backend retry endpoint");
  check(retryRoute.includes("encodeURIComponent(id)"), "Retry route encodes id");
  check(retryRoute.includes('method: "POST"'), "Retry route uses POST");
}

// 4. API client contract
console.log("\n[Test 4] Frontend API client contract");
{
  const client = read("lib/api/notifications.ts");
  check(client.includes("/api/admin/notifications/outbox"), "Client calls admin outbox endpoint");
  check(client.includes("retryAdminNotificationOutboxItem"), "Client exposes retry function");
  check(client.includes("encodeURIComponent(id)"), "Client encodes retry id");
  check(client.includes('method: "POST"'), "Retry uses POST");
  check(!client.includes("payload"), "Client does not reference payload secrets");
}

console.log("\n========================================================");
if (failed > 0) {
  console.error(`? ${failed} test(s) failed, ${passed} passed`);
  process.exit(1);
} else {
  console.log(`? ALL ${passed} ADMIN NOTIFICATION OUTBOX FRONTEND TESTS PASSED`);
}
