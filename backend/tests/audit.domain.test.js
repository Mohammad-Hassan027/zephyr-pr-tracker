import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_AUDIT_ACTIONS,
  AUDIT_WORKFLOW_ACTIONS,
  buildAuditEventId,
  getActionQueryValues,
  normalizeAuditAction,
  sanitizeAuditChanges,
  serializeAuditEvent,
} from "../utils/audit-events.js";

test("Audit Domain: action normalization and query value expansion", () => {
  assert.equal(normalizeAuditAction("  SUBMITTED "), "submitted");
  assert.equal(normalizeAuditAction("checked_in"), "check_in");
  assert.equal(normalizeAuditAction("CHECK_IN_OVERRIDE"), "check_in_override");
  assert.equal(normalizeAuditAction(""), "");
  assert.equal(normalizeAuditAction(null), "");

  assert.deepEqual(getActionQueryValues("check_in"), ["check_in", "checked_in"]);
  assert.deepEqual(getActionQueryValues("waitlist_promoted"), ["waitlist_promoted"]);
  assert.equal(getActionQueryValues("   "), null);

  for (const required of [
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
    assert.ok(AUDIT_WORKFLOW_ACTIONS.includes(required), `Missing workflow action: ${required}`);
    assert.ok(ALL_AUDIT_ACTIONS.includes(required), `Missing action in registry: ${required}`);
  }
});

test("Audit Domain: buildAuditEventId produces stable IDs", () => {
  assert.equal(
    buildAuditEventId("reg123", { _id: "hist456" }, 2),
    "reg123:hist456",
  );
  assert.equal(
    buildAuditEventId("reg123", {}, 3),
    "reg123:idx-3",
  );
});

test("Audit Domain: sanitizeAuditChanges removes secret/token fields", () => {
  const sanitized = sanitizeAuditChanges({
    utr: { from: "OLD123", to: "NEW456" },
    accessTokenHash: { from: "secret1", to: "secret2" },
    webhookSecret: "whsec_123",
    nested: { amount: 200, keySecret: "rzp_secret" },
  });

  assert.deepEqual(sanitized, {
    utr: { from: "OLD123", to: "NEW456" },
    nested: { amount: 200 },
  });
  assert.equal(sanitizeAuditChanges(null), null);
  assert.equal(sanitizeAuditChanges({ accessToken: "raw" }), null);
});

test("Audit Domain: serializeAuditEvent produces event-level structure without sensitive tokens", () => {
  const row = {
    _id: "65a000000000000000000001",
    regNo: "REG-0042",
    studentName: "Priya Nair",
    studentEmail: "priya@example.com",
    studentPhone: "9876543210",
    college: "NIT Test",
    amount: 250,
    utr: "UTR999",
    referralCode: "PR01",
    paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/zephyr-payments/p.png",
    paymentState: "paid",
    status: "approved",
    reviewedBy: "PR01",
    rejectionReason: null,
    correctionNote: "Updated UTR",
    attendanceStatus: "present",
    checkedInAt: new Date("2026-10-10T10:00:00.000Z"),
    checkedInBy: "PR01",
    checkInSource: "qr_scan",
    accessTokenHash: "sha256-sensitive-hash",
    accessToken: "raw-sensitive-token",
    paymentSecret: "rzp_live_secret",
    webhookSecret: "whsec_live_secret",
    eventSummary: {
      _id: "65a000000000000000000099",
      name: "Tech Summit",
      slug: "tech-summit",
      venue: "Auditorium",
      fee: 250,
      date: new Date("2026-10-10T09:00:00.000Z"),
    },
    historyEntry: {
      _id: "65a000000000000000000777",
      action: "checked_in",
      status: "approved",
      performedBy: "PR01",
      note: "QR entry pass scanned",
      changes: {
        utr: { from: "UTR111", to: "UTR999" },
        accessTokenHash: { from: "a", to: "b" },
      },
      timestamp: new Date("2026-10-10T10:00:00.000Z"),
    },
    historyIndex: 2,
    history: [
      {
        action: "submitted",
        status: "pending",
        performedBy: "contributor",
        note: "Initial submission",
        timestamp: new Date("2026-10-01T10:00:00.000Z"),
      },
    ],
    createdAt: new Date("2026-10-01T10:00:00.000Z"),
    updatedAt: new Date("2026-10-10T10:00:00.000Z"),
  };

  const serialized = serializeAuditEvent(row);

  assert.equal(serialized.auditEventId, "65a000000000000000000001:65a000000000000000000777");
  assert.equal(serialized.registrationId, "65a000000000000000000001");
  assert.equal(serialized.regNo, "REG-0042");
  assert.equal(serialized.studentName, "Priya Nair");
  assert.equal(serialized.event?.slug, "tech-summit");
  assert.equal(serialized.action, "check_in");
  assert.equal(serialized.rawAction, "checked_in");
  assert.equal(serialized.registrationStatus, "approved");
  assert.equal(serialized.actor, "PR01");
  assert.equal(serialized.note, "QR entry pass scanned");
  assert.deepEqual(serialized.changes, { utr: { from: "UTR111", to: "UTR999" } });
  assert.equal(serialized.timestamp, "2026-10-10T10:00:00.000Z");

  // Sensitive fields must never appear
  assert.equal("accessTokenHash" in serialized, false);
  assert.equal("accessToken" in serialized, false);
  assert.equal("paymentSecret" in serialized, false);
  assert.equal("webhookSecret" in serialized, false);
  const serializedJson = JSON.stringify(serialized);
  assert.equal(serializedJson.includes("sha256-sensitive-hash"), false);
  assert.equal(serializedJson.includes("raw-sensitive-token"), false);
  assert.equal(serializedJson.includes("rzp_live_secret"), false);
  assert.equal(serializedJson.includes("whsec_live_secret"), false);
});
