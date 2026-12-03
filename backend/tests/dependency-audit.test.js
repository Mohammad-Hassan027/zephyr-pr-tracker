/**
 * Dependency Security Audit Runner & Exceptions Policy Tests
 *
 * Verifies:
 * 1. High/critical advisories fail by default while moderate/low pass at high threshold.
 * 2. Valid temporary exceptions allow targeted advisories only for matching workspace/package/GHSA.
 * 3. Expired, wildcard, or incomplete exceptions fail loudly.
 * 4. Repository `security/audit-exceptions.json` and `.github/workflows/ci.yml` conform to policy.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluateAudit,
  loadExceptions,
  validateException,
} from "../../scripts/dependency-audit.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");

function makeSampleAuditReport(vulnerabilities, metadataCounts) {
  return {
    auditReportVersion: 2,
    vulnerabilities,
    metadata: {
      vulnerabilities: {
        info: 0,
        low: 0,
        moderate: 0,
        high: 0,
        critical: 0,
        total: 0,
        ...metadataCounts,
      },
    },
  };
}

test("Dependency Security Audit Runner", async (t) => {
  await t.test("fails on unexcepted high or critical vulnerabilities", () => {
    const report = makeSampleAuditReport(
      {
        "body-parser": {
          name: "body-parser",
          severity: "high",
          isDirect: false,
          fixAvailable: true,
          via: [
            {
              source: 1243073,
              name: "body-parser",
              title: "DoS vulnerability",
              url: "https://github.com/advisories/GHSA-27r3-jxmh-p828",
              severity: "high",
            },
          ],
        },
      },
      { high: 1, total: 1 }
    );

    const evaluation = evaluateAudit({
      workspace: "backend",
      auditReport: report,
      exceptionsData: { valid: [], invalid: [] },
      auditLevel: "high",
      nowMs: Date.parse("2026-12-03T00:00:00Z"),
    });

    assert.equal(evaluation.passed, false);
    assert.equal(evaluation.unexcepted.length, 1);
    assert.equal(evaluation.unexcepted[0].ghsa, "GHSA-27R3-JXMH-P828");
  });

  await t.test("passes when only moderate or low vulnerabilities exist at high threshold", () => {
    const report = makeSampleAuditReport(
      {
        minimatch: {
          name: "minimatch",
          severity: "moderate",
          isDirect: false,
          fixAvailable: true,
          via: [
            {
              source: 1240100,
              name: "minimatch",
              title: "ReDoS",
              url: "https://github.com/advisories/GHSA-g3hv-75wg-m249",
              severity: "moderate",
            },
          ],
        },
      },
      { moderate: 1, total: 1 }
    );

    const evaluation = evaluateAudit({
      workspace: "backend",
      auditReport: report,
      exceptionsData: { valid: [], invalid: [] },
      auditLevel: "high",
      nowMs: Date.parse("2026-12-03T00:00:00Z"),
    });

    assert.equal(evaluation.passed, true);
    assert.equal(evaluation.unexcepted.length, 0);
  });

  await t.test("applies valid non-expired temporary exception scoped to workspace/package/GHSA", () => {
    const report = makeSampleAuditReport(
      {
        "proxy-addr": {
          name: "proxy-addr",
          severity: "critical",
          isDirect: false,
          fixAvailable: false,
          via: [
            {
              source: 1241210,
              name: "proxy-addr",
              title: "IP spoofing",
              url: "https://github.com/advisories/GHSA-jqcg-44mw-7w3h",
              severity: "critical",
            },
          ],
        },
      },
      { critical: 1, total: 1 }
    );

    const validException = validateException(
      {
        workspace: "backend",
        package: "proxy-addr",
        ghsa: "GHSA-jqcg-44mw-7w3h",
        owner: "@backend-team",
        rationale: "Upstream patch pending; trust proxy is restricted to Render edge.",
        expiresAt: "2026-12-31",
      },
      0
    );
    assert.equal(validException.valid, true);

    const backendEval = evaluateAudit({
      workspace: "backend",
      auditReport: report,
      exceptionsData: { valid: [validException.normalized], invalid: [] },
      auditLevel: "high",
      nowMs: Date.parse("2026-12-15T12:00:00Z"),
    });
    assert.equal(backendEval.passed, true);
    assert.equal(backendEval.excepted.length, 1);

    // Same advisory in frontend must NOT be suppressed by a backend-scoped exception
    const frontendEval = evaluateAudit({
      workspace: "frontend",
      auditReport: report,
      exceptionsData: { valid: [validException.normalized], invalid: [] },
      auditLevel: "high",
      nowMs: Date.parse("2026-12-15T12:00:00Z"),
    });
    assert.equal(frontendEval.passed, false);
    assert.equal(frontendEval.unexcepted.length, 1);
  });

  await t.test("fails when a temporary exception is expired", () => {
    const report = makeSampleAuditReport({}, {});
    const ex = validateException(
      {
        workspace: "frontend",
        package: "next",
        ghsa: "GHSA-vcvr-r3jv-pc5j",
        owner: "@frontend-team",
        rationale: "Waiting for coordinated Next.js patch verification.",
        expiresAt: "2026-12-01",
      },
      0
    );
    assert.equal(ex.valid, true);

    const evaluation = evaluateAudit({
      workspace: "frontend",
      auditReport: report,
      exceptionsData: { valid: [ex.normalized], invalid: [] },
      auditLevel: "high",
      nowMs: Date.parse("2026-12-02T00:00:01Z"),
    });

    assert.equal(evaluation.passed, false);
    assert.equal(evaluation.expiredExceptions.length, 1);
  });

  await t.test("rejects wildcard, missing owner/rationale, and invalid expiry dates", () => {
    const badWildcard = validateException(
      {
        workspace: "backend",
        package: "*",
        ghsa: "GHSA-1111-2222-3333",
        owner: "@sec",
        rationale: "Blanket ignore all packages",
        expiresAt: "2026-12-31",
      },
      0
    );
    assert.equal(badWildcard.valid, false);

    const badDate = validateException(
      {
        workspace: "backend",
        package: "mongoose",
        ghsa: "GHSA-gg4r-jv3p-qx3c",
        owner: "@sec",
        rationale: "Temporary hold during migration",
        expiresAt: "2026-02-30",
      },
      1
    );
    assert.equal(badDate.valid, false);

    const badOwner = validateException(
      {
        workspace: "frontend",
        package: "next",
        ghsa: "GHSA-vcvr-r3jv-pc5j",
        owner: "",
        rationale: "Temporary hold during migration",
        expiresAt: "2026-12-31",
      },
      2
    );
    assert.equal(badOwner.valid, false);
  });

  await t.test("repository security/audit-exceptions.json and ci.yml conform to policy", () => {
    const exceptionsPath = path.join(ROOT_DIR, "security", "audit-exceptions.json");
    const loaded = loadExceptions(exceptionsPath);
    assert.equal(loaded.invalid.length, 0, `Invalid exceptions: ${loaded.invalid.join("; ")}`);

    const ciPath = path.join(ROOT_DIR, ".github", "workflows", "ci.yml");
    const ciContent = fs.readFileSync(ciPath, "utf-8");
    assert.ok(!ciContent.includes("continue-on-error: true"), "CI must not use continue-on-error: true");
    assert.ok(ciContent.includes("scripts/dependency-audit.js --workspace backend"));
    assert.ok(ciContent.includes("scripts/dependency-audit.js --workspace frontend"));
  });
});
