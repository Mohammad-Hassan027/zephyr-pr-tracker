/**
 * frontend/tests/audit-log.test.js
 *
 * Tests for Phase 2 Frontend Workflow Audit Log helpers & UI wiring:
 * 1. Action badge configuration for workflow & payment audit actions
 * 2. Before/after change extraction formatting
 * 3. Audit query parameter builder
 * 4. Static wiring checks for audit/page.tsx, export.ts, BFF proxy, and RegistrationTimeline
 *
 * Run: node tests/audit-log.test.js
 */

"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const {
  getAuditActionBadgeConfig,
  getAuditActionFilterOptions,
  extractAuditChangeRows,
  buildAuditQueryParams,
} = require("../lib/audit-log.js");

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

console.log("\n=== RUNNING FRONTEND WORKFLOW AUDIT LOG TESTS ===");

// 1. Action badges & filter options
console.log("\n[Test 1] Action badge config & filter options");
{
  const options = getAuditActionFilterOptions();
  const values = options.map((o) => o.value);
  for (const expected of [
    "submitted",
    "waitlisted",
    "waitlist_promoted",
    "requested_correction",
    "resubmitted",
    "approved",
    "rejected",
    "cancelled",
    "duplicate_flag_resolved",
    "check_in",
    "check_in_override",
  ]) {
    check(values.includes(expected), `Includes filter option '${expected}'`);
    const cfg = getAuditActionBadgeConfig(expected);
    check(Boolean(cfg.label && cfg.badgeClass), `Badge config exists for '${expected}'`);
  }

  const legacyCheckIn = getAuditActionBadgeConfig("checked_in");
  check(
    legacyCheckIn.action === "check_in" && legacyCheckIn.label === "Check-In",
    "Normalizes legacy 'checked_in' alias to 'Check-In'",
  );
}

// 2. Before / after change extraction
console.log("\n[Test 2] Before / after change extraction");
{
  const rows = extractAuditChangeRows({
    utr: { from: "OLD123", to: "NEW456" },
    amount: { from: 0, to: 150 },
    paymentScreenshot: { from: "previous", to: "updated" },
  });
  check(rows.length === 3, "Extracts all 3 changed fields");
  check(
    rows[0].label === "UTR" && rows[0].from === "OLD123" && rows[0].to === "NEW456",
    "Formats UTR before/after values",
  );
  check(
    rows[1].label === "Amount" && rows[1].from === "0" && rows[1].to === "150",
    "Preserves numeric zero in 'from'",
  );
  check(extractAuditChangeRows(null).length === 0, "Handles null changes safely");
}

// 3. Query params builder
console.log("\n[Test 3] Audit query params builder");
{
  const params = buildAuditQueryParams({
    page: 2,
    limit: 20,
    action: "waitlist_promoted",
    event: "alpha-hackathon",
    status: "approved",
    reviewer: "AMAN12",
    search: "REG-0001",
    from: "2026-10-01",
    to: "2026-10-31",
  });
  check(params.get("page") === "2", "Sets page=2");
  check(params.get("action") === "waitlist_promoted", "Sets action");
  check(params.get("event") === "alpha-hackathon", "Sets event");
  check(params.get("status") === "approved", "Sets status");
  check(params.get("reviewer") === "AMAN12", "Sets reviewer");
  check(params.get("search") === "REG-0001", "Sets search");
  check(params.get("from") === "2026-10-01", "Sets from date");
  check(params.get("to") === "2026-10-31", "Sets to date");

  const defaultParams = buildAuditQueryParams({ action: "all", event: "all", status: "all" });
  check(
    !defaultParams.has("action") && !defaultParams.has("event") && !defaultParams.has("status"),
    "Omits 'all' sentinel filters",
  );
}

// 4. Static UI, BFF proxy, and timeline preservation checks
console.log("\n[Test 4] Static wiring & timeline preservation checks");
{
  const exportProxyPath = path.join(
    __dirname,
    "../app/api/admin/registrations/audit/export/route.ts",
  );
  check(fs.existsSync(exportProxyPath), "BFF proxy /api/admin/registrations/audit/export exists");
  if (fs.existsSync(exportProxyPath)) {
    const src = fs.readFileSync(exportProxyPath, "utf8");
    check(
      src.includes("ADMIN_SESSION_COOKIE") && src.includes("/registrations/audit/export"),
      "Audit export BFF proxy enforces ADMIN_SESSION_COOKIE",
    );
  }

  const auditPageSrc = fs.readFileSync(
    path.join(__dirname, "../app/admin/audit/page.tsx"),
    "utf8",
  );
  check(
    auditPageSrc.includes("AuditEventItem") &&
      auditPageSrc.includes("actionFilter") &&
      auditPageSrc.includes("eventFilter") &&
      auditPageSrc.includes("searchFilter") &&
      auditPageSrc.includes("extractAuditChangeRows") &&
      auditPageSrc.includes("RegistrationTimeline"),
    "audit/page.tsx renders event-level rows, filters, changes diff, and preserves RegistrationTimeline",
  );

  const exportSrc = fs.readFileSync(
    path.join(__dirname, "../lib/api/export.ts"),
    "utf8",
  );
  check(
    exportSrc.includes("/api/admin/registrations/audit/export") &&
      exportSrc.includes('params.type === "audit"'),
    "export.ts routes audit CSV export to /api/admin/registrations/audit/export",
  );
}

console.log("\n========================================================");
if (failed > 0) {
  console.error(`❌ ${failed} test(s) failed, ${passed} passed`);
  process.exit(1);
} else {
  console.log(`✅ ALL ${passed} FRONTEND AUDIT LOG TESTS PASSED`);
}
