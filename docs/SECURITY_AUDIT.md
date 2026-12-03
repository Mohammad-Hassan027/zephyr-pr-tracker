# Dependency Security Audit Policy

Zephyr PR Tracker runs independent dependency vulnerability audits for `backend` and `frontend` in Continuous Integration (`.github/workflows/ci.yml`) via `scripts/dependency-audit.js`.

## Default Gate Behavior

- **Fail threshold:** `high` and `critical` vulnerabilities fail CI by default (`--audit-level high`).
- **Informational severities:** `moderate`, `low`, and `info` vulnerabilities are printed in the audit summary for visibility without failing the build.
- **Independent workspace audits:** `backend` (`backend/package-lock.json`) and `frontend` (`frontend/package-lock.json`) are audited separately in their respective CI jobs (`backend-test` and `frontend-check`).
- **No silent suppression:** `continue-on-error: true` is prohibited on dependency audit steps, and registry/network failures fail loudly rather than passing silently.

## Running Locally

```bash
# Audit both workspaces
npm run audit:all

# Audit individually
npm run audit:backend
npm run audit:frontend
```

To remediate fixable vulnerabilities:

```bash
npm --prefix backend audit fix
npm --prefix frontend audit fix
```

Always run the relevant test suites (`npm run check:all` and `npm --prefix frontend test`) after updating lockfiles.

## Temporary Exception Mechanism

If a `high` or `critical` advisory has no safe upgrade path yet (e.g., upstream fix is unavailable or requires an invasive major migration), a **temporary, reviewed, time-bounded exception** may be added to `security/audit-exceptions.json`.

### Rules & Guardrails

- **No global suppression:** Wildcards (`*`) for packages or workspaces are rejected by `scripts/dependency-audit.js`.
- **Advisory-specific:** Each exception must target an exact GitHub Advisory ID (`GHSA-xxxx-xxxx-xxxx`), a specific `workspace` (`"backend"` or `"frontend"`), and an exact `package` name.
- **Accountable owner & rationale:** Every entry requires a named `owner` and a clear `rationale` (minimum 10 characters) explaining why the vulnerability cannot be immediately patched and what mitigations apply.
- **Hard expiry date:** Every entry requires an `expiresAt` date (`YYYY-MM-DD`, UTC). Once `expiresAt` passes, CI **automatically fails** until the dependency is upgraded or the exception is renewed through code review.
- **Cleanup:** When an excepted vulnerability is no longer present in `npm audit`, the runner logs a stale-exception notice so maintainers can prune `security/audit-exceptions.json`.

### Example `security/audit-exceptions.json` Entry

```json
{
  "version": 1,
  "exceptions": [
    {
      "workspace": "backend",
      "package": "example-pkg",
      "ghsa": "GHSA-1234-5678-9abc",
      "owner": "@platform-maintainers",
      "rationale": "Upstream patch requires major v9 migration; affected parser path is unused in Zephyr.",
      "expiresAt": "2026-12-31"
    }
  ]
}
```
