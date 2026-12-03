#!/usr/bin/env node
/**
 * Actionable Dependency Security Audit Runner
 *
 * Runs `npm audit --json` independently per workspace (`backend` or `frontend`),
 * fails on unexcepted high/critical vulnerabilities (configurable via --audit-level),
 * and enforces explicit, reviewed, time-bounded temporary exceptions defined in
 * `security/audit-exceptions.json`.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const VALID_WORKSPACES = new Set(["backend", "frontend"]);
const SEVERITY_RANK = {
  info: 0,
  low: 1,
  moderate: 2,
  high: 3,
  critical: 4,
};
const GHSA_REGEX = /^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i;
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function parseArgs(argv) {
  const args = {
    workspace: "",
    auditLevel: "high",
    exceptionsPath: path.join(ROOT_DIR, "security", "audit-exceptions.json"),
    inputPath: "",
    now: "",
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--workspace" || token === "-w") {
      args.workspace = String(argv[++i] || "").trim();
    } else if (token.startsWith("--workspace=")) {
      args.workspace = token.slice("--workspace=".length).trim();
    } else if (token === "--audit-level" || token === "-l") {
      args.auditLevel = String(argv[++i] || "").trim().toLowerCase();
    } else if (token.startsWith("--audit-level=")) {
      args.auditLevel = token.slice("--audit-level=".length).trim().toLowerCase();
    } else if (token === "--exceptions") {
      args.exceptionsPath = path.resolve(String(argv[++i] || "").trim());
    } else if (token.startsWith("--exceptions=")) {
      args.exceptionsPath = path.resolve(token.slice("--exceptions=".length).trim());
    } else if (token === "--input") {
      args.inputPath = path.resolve(String(argv[++i] || "").trim());
    } else if (token.startsWith("--input=")) {
      args.inputPath = path.resolve(token.slice("--input=".length).trim());
    } else if (token === "--now") {
      args.now = String(argv[++i] || "").trim();
    } else if (token.startsWith("--now=")) {
      args.now = token.slice("--now=".length).trim();
    } else if (token === "--help" || token === "-h") {
      args.help = true;
    } else {
      throw new Error(`Unknown CLI argument: ${token}`);
    }
  }

  return args;
}

function parseUtcExpiryEndMs(dateStr) {
  if (!DATE_YYYY_MM_DD_REGEX.test(dateStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt.getTime();
}

export function validateException(entry, index) {
  const errors = [];
  const label = `exceptions[${index}]`;

  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return { valid: false, errors: [`${label}: must be a JSON object.`] };
  }

  if (!VALID_WORKSPACES.has(entry.workspace)) {
    errors.push(`${label}.workspace: must be "backend" or "frontend" (got "${entry.workspace ?? ""}").`);
  }

  const pkg = typeof entry.package === "string" ? entry.package.trim() : "";
  if (!pkg || pkg === "*") {
    errors.push(`${label}.package: must be a specific non-empty package name (wildcards are disallowed).`);
  }

  const ghsa = typeof entry.ghsa === "string" ? entry.ghsa.trim().toUpperCase() : "";
  if (!GHSA_REGEX.test(ghsa)) {
    errors.push(`${label}.ghsa: must be an explicit GitHub Advisory ID (GHSA-xxxx-xxxx-xxxx).`);
  }

  const owner = typeof entry.owner === "string" ? entry.owner.trim() : "";
  if (owner.length < 2) {
    errors.push(`${label}.owner: must identify an accountable owner (e.g. "@username" or team name).`);
  }

  const rationale = typeof entry.rationale === "string" ? entry.rationale.trim() : "";
  if (rationale.length < 10) {
    errors.push(`${label}.rationale: must provide a clear rationale (at least 10 characters).`);
  }

  const expiresAt = typeof entry.expiresAt === "string" ? entry.expiresAt.trim() : "";
  const expiryEndMs = parseUtcExpiryEndMs(expiresAt);
  if (expiryEndMs === null) {
    errors.push(`${label}.expiresAt: must be a valid calendar date in YYYY-MM-DD format.`);
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      workspace: entry.workspace,
      package: pkg,
      ghsa,
      owner,
      rationale,
      expiresAt,
      expiryEndMs,
    },
  };
}

export function loadExceptions(exceptionsPath) {
  if (!fs.existsSync(exceptionsPath)) {
    throw new Error(`Exceptions file not found: ${exceptionsPath}`);
  }

  const raw = fs.readFileSync(exceptionsPath, "utf-8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Failed to parse ${exceptionsPath} as JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.exceptions)) {
    throw new Error(`${exceptionsPath} must contain a top-level "exceptions" array.`);
  }

  const valid = [];
  const invalid = [];
  const seenKeys = new Set();

  parsed.exceptions.forEach((entry, idx) => {
    const result = validateException(entry, idx);
    if (!result.valid) {
      invalid.push(...result.errors);
      return;
    }

    const dedupeKey = `${result.normalized.workspace}::${result.normalized.package}::${result.normalized.ghsa}`;
    if (seenKeys.has(dedupeKey)) {
      invalid.push(`exceptions[${idx}]: duplicate exception for ${dedupeKey}.`);
      return;
    }
    seenKeys.add(dedupeKey);
    valid.push(result.normalized);
  });

  return { valid, invalid };
}

function extractGhsaId(advisory) {
  const url = typeof advisory.url === "string" ? advisory.url : "";
  const match = url.match(/GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}/i);
  if (match) {
    return match[0].toUpperCase();
  }
  return advisory.source ? `NPM-${advisory.source}` : "UNKNOWN-ADVISORY";
}

export function extractActionableAdvisories(auditReport, thresholdLevel = "high") {
  const thresholdRank = SEVERITY_RANK[thresholdLevel];
  if (thresholdRank === undefined) {
    throw new Error(`Unsupported audit-level "${thresholdLevel}". Expected "high" or "critical".`);
  }

  if (!auditReport || typeof auditReport !== "object") {
    throw new Error("Audit report is empty or not an object.");
  }

  if (auditReport.error) {
    const code = auditReport.error.code || "AUDIT_ERROR";
    const summary = auditReport.error.summary || JSON.stringify(auditReport.error);
    throw new Error(`npm audit returned an error (${code}): ${summary}`);
  }

  const vulnerabilities = auditReport.vulnerabilities || {};
  const byKey = new Map();

  for (const [pkgKey, vuln] of Object.entries(vulnerabilities)) {
    if (!vuln || !Array.isArray(vuln.via)) continue;
    for (const item of vuln.via) {
      if (!item || typeof item !== "object") continue;
      const sev = String(item.severity || vuln.severity || "").toLowerCase();
      const sevRank = SEVERITY_RANK[sev] ?? -1;
      if (sevRank < thresholdRank) continue;

      const pkgName = String(item.name || vuln.name || pkgKey);
      const ghsa = extractGhsaId(item);
      const dedupeKey = `${pkgName}::${ghsa}`;
      if (!byKey.has(dedupeKey)) {
        byKey.set(dedupeKey, {
          package: pkgName,
          ghsa,
          severity: sev,
          title: item.title || "Security advisory",
          url: item.url || "",
          isDirect: Boolean(vuln.isDirect),
          fixAvailable: Boolean(vuln.fixAvailable),
          range: item.range || vuln.range || "",
        });
      }
    }
  }

  const advisories = Array.from(byKey.values()).sort((a, b) => {
    const sevDiff = (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0);
    if (sevDiff !== 0) return sevDiff;
    return a.package.localeCompare(b.package);
  });

  const metaCounts = auditReport.metadata?.vulnerabilities || {};
  const thresholdCountFromMeta =
    thresholdLevel === "critical"
      ? Number(metaCounts.critical || 0)
      : Number(metaCounts.high || 0) + Number(metaCounts.critical || 0);

  if (thresholdCountFromMeta > 0 && advisories.length === 0) {
    throw new Error(
      `npm audit metadata reports ${thresholdCountFromMeta} ${thresholdLevel}+ vulnerabilities, ` +
        "but no advisory details could be extracted. Refusing to pass silently."
    );
  }

  return {
    advisories,
    metadata: {
      info: Number(metaCounts.info || 0),
      low: Number(metaCounts.low || 0),
      moderate: Number(metaCounts.moderate || 0),
      high: Number(metaCounts.high || 0),
      critical: Number(metaCounts.critical || 0),
      total: Number(metaCounts.total || 0),
    },
  };
}

export function evaluateAudit({
  workspace,
  auditReport,
  exceptionsData,
  auditLevel = "high",
  nowMs = Date.now(),
}) {
  if (!VALID_WORKSPACES.has(workspace)) {
    throw new Error(`Invalid workspace "${workspace}". Must be "backend" or "frontend".`);
  }

  const { advisories, metadata } = extractActionableAdvisories(auditReport, auditLevel);
  const invalidExceptions = [...(exceptionsData.invalid || [])];
  const workspaceExceptions = (exceptionsData.valid || []).filter(
    (ex) => ex.workspace === workspace
  );

  const expiredExceptions = [];
  const activeExceptionsByKey = new Map();

  for (const ex of workspaceExceptions) {
    if (nowMs > ex.expiryEndMs) {
      expiredExceptions.push(ex);
    } else {
      activeExceptionsByKey.set(`${ex.package}::${ex.ghsa}`, ex);
    }
  }

  const unexcepted = [];
  const excepted = [];
  const matchedExceptionKeys = new Set();

  for (const adv of advisories) {
    const key = `${adv.package}::${adv.ghsa}`;
    const matched = activeExceptionsByKey.get(key);
    if (matched) {
      matchedExceptionKeys.add(key);
      excepted.push({ advisory: adv, exception: matched });
    } else {
      unexcepted.push(adv);
    }
  }

  const staleExceptions = workspaceExceptions.filter(
    (ex) => nowMs <= ex.expiryEndMs && !matchedExceptionKeys.has(`${ex.package}::${ex.ghsa}`)
  );

  const passed =
    invalidExceptions.length === 0 &&
    expiredExceptions.length === 0 &&
    unexcepted.length === 0;

  return {
    passed,
    workspace,
    auditLevel,
    metadata,
    unexcepted,
    excepted,
    expiredExceptions,
    invalidExceptions,
    staleExceptions,
  };
}

function runNpmAuditJson(workspace) {
  const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npmBin, ["--prefix", workspace, "audit", "--json"], {
    cwd: ROOT_DIR,
    encoding: "utf-8",
    maxBuffer: 20 * 1024 * 1024,
    shell: process.platform === "win32",
  });

  if (result.error) {
    throw new Error(`Failed to execute ${npmBin} audit for ${workspace}: ${result.error.message}`);
  }

  const stdout = (result.stdout || "").trim();
  if (!stdout) {
    const stderr = (result.stderr || "").trim();
    throw new Error(
      `npm audit produced no JSON output for ${workspace} (exit ${result.status}): ${stderr}`
    );
  }

  try {
    return JSON.parse(stdout);
  } catch (err) {
    throw new Error(`Failed to parse npm audit JSON for ${workspace}: ${err.message}`);
  }
}

function formatEvaluationReport(evaluation) {
  const lines = [];
  const {
    workspace,
    auditLevel,
    metadata,
    unexcepted,
    excepted,
    expiredExceptions,
    invalidExceptions,
    staleExceptions,
    passed,
  } = evaluation;

  lines.push("================================================================================");
  lines.push(`  DEPENDENCY SECURITY AUDIT — ${workspace.toUpperCase()} (fail threshold: ${auditLevel}+)`);
  lines.push("================================================================================");
  lines.push(
    `Summary: ${metadata.critical} critical, ${metadata.high} high, ${metadata.moderate} moderate, ${metadata.low} low (${metadata.total} total)`
  );

  if (invalidExceptions.length > 0) {
    lines.push("\n[INVALID EXCEPTIONS]");
    for (const err of invalidExceptions) {
      lines.push(`  ✖ ${err}`);
    }
  }

  if (expiredExceptions.length > 0) {
    lines.push("\n[EXPIRED TEMPORARY EXCEPTIONS]");
    for (const ex of expiredExceptions) {
      lines.push(
        `  ✖ ${ex.package} (${ex.ghsa}) expired on ${ex.expiresAt} (owner: ${ex.owner})`
      );
    }
  }

  if (unexcepted.length > 0) {
    lines.push(`\n[BLOCKING VULNERABILITIES (${auditLevel}+)]`);
    for (const adv of unexcepted) {
      const directLabel = adv.isDirect ? "direct" : "transitive";
      const fixLabel = adv.fixAvailable ? "fix available via npm audit fix" : "no automatic fix";
      lines.push(`  ✖ [${adv.severity.toUpperCase()}] ${adv.package} (${adv.ghsa}, ${directLabel})`);
      lines.push(`    Title: ${adv.title}`);
      lines.push(`    Fix:   ${fixLabel}`);
      if (adv.url) {
        lines.push(`    URL:   ${adv.url}`);
      }
    }
  }

  if (excepted.length > 0) {
    lines.push("\n[ACTIVE TEMPORARY EXCEPTIONS APPLIED]");
    for (const { advisory, exception } of excepted) {
      lines.push(
        `  ! [${advisory.severity.toUpperCase()}] ${advisory.package} (${advisory.ghsa}) — owner: ${exception.owner}, expires: ${exception.expiresAt}`
      );
      lines.push(`    Rationale: ${exception.rationale}`);
    }
  }

  if (staleExceptions.length > 0) {
    lines.push("\n[STALE EXCEPTIONS NOTICE]");
    for (const ex of staleExceptions) {
      lines.push(
        `  ℹ ${ex.package} (${ex.ghsa}) is no longer reported in ${workspace}; remove it from security/audit-exceptions.json.`
      );
    }
  }

  lines.push("\n--------------------------------------------------------------------------------");
  if (passed) {
    lines.push(`✅ ${workspace.toUpperCase()} dependency audit PASSED (${unexcepted.length} blocking vulnerabilities)`);
  } else {
    lines.push(`❌ ${workspace.toUpperCase()} dependency audit FAILED`);
  }
  lines.push("--------------------------------------------------------------------------------\n");

  return lines.join("\n");
}

function writeGitHubStepSummary(evaluation) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;

  const { workspace, auditLevel, metadata, unexcepted, excepted, expiredExceptions, invalidExceptions, passed } =
    evaluation;

  const md = [
    `### Dependency Security Audit: \`${workspace}\` (${passed ? "Passed" : "Failed"})`,
    "",
    `- **Threshold:** \`${auditLevel}+\``,
    `- **Counts:** ${metadata.critical} critical · ${metadata.high} high · ${metadata.moderate} moderate · ${metadata.low} low`,
    `- **Blocking advisories:** ${unexcepted.length}`,
    `- **Active temporary exceptions:** ${excepted.length}`,
    `- **Expired/invalid exceptions:** ${expiredExceptions.length + invalidExceptions.length}`,
    "",
  ];

  if (unexcepted.length > 0) {
    md.push("| Severity | Package | Advisory | Fix Available | Title |");
    md.push("| --- | --- | --- | --- | --- |");
    for (const adv of unexcepted) {
      const advLink = adv.url ? `[${adv.ghsa}](${adv.url})` : adv.ghsa;
      md.push(
        `| ${adv.severity.toUpperCase()} | \`${adv.package}\` | ${advLink} | ${adv.fixAvailable ? "Yes" : "No"} | ${adv.title.replace(/\|/g, "\\|")} |`
      );
    }
    md.push("");
  }

  if (excepted.length > 0) {
    md.push("**Active Exceptions:**");
    for (const { advisory, exception } of excepted) {
      md.push(
        `- \`${advisory.package}\` (${advisory.ghsa}) — Owner: \`${exception.owner}\`, Expires: \`${exception.expiresAt}\` — ${exception.rationale}`
      );
    }
    md.push("");
  }

  fs.appendFileSync(summaryPath, `${md.join("\n")}\n`, "utf-8");
}

export function runCli(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);

  if (args.help) {
    console.log(
      "Usage: node scripts/dependency-audit.js --workspace <backend|frontend> [--audit-level high|critical] [--exceptions <path>] [--input <audit-json-path>] [--now <ISO-date>]"
    );
    return 0;
  }

  if (!VALID_WORKSPACES.has(args.workspace)) {
    throw new Error("--workspace must be either 'backend' or 'frontend'.");
  }

  if (!["high", "critical"].includes(args.auditLevel)) {
    throw new Error("--audit-level must be 'high' or 'critical'.");
  }

  const nowMs = args.now ? Date.parse(args.now) : Date.now();
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid --now timestamp: ${args.now}`);
  }

  const exceptionsData = loadExceptions(args.exceptionsPath);
  const auditReport = args.inputPath
    ? JSON.parse(fs.readFileSync(args.inputPath, "utf-8"))
    : runNpmAuditJson(args.workspace);

  const evaluation = evaluateAudit({
    workspace: args.workspace,
    auditReport,
    exceptionsData,
    auditLevel: args.auditLevel,
    nowMs,
  });

  const report = formatEvaluationReport(evaluation);
  if (evaluation.passed) {
    console.log(report);
  } else {
    console.error(report);
    if (process.env.GITHUB_ACTIONS === "true") {
      for (const adv of evaluation.unexcepted) {
        console.error(
          `::error title=Dependency Vulnerability (${args.workspace})::[${adv.severity.toUpperCase()}] ${adv.package} (${adv.ghsa}): ${adv.title}`
        );
      }
      for (const ex of evaluation.expiredExceptions) {
        console.error(
          `::error title=Expired Security Exception (${args.workspace})::${ex.package} (${ex.ghsa}) expired on ${ex.expiresAt} (owner: ${ex.owner})`
        );
      }
    }
  }

  writeGitHubStepSummary(evaluation);
  return evaluation.passed ? 0 : 1;
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  try {
    process.exit(runCli());
  } catch (err) {
    console.error(`FATAL: ${err.message}`);
    process.exit(1);
  }
}
