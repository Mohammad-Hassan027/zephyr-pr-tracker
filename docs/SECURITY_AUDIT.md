# Dependency Security Audit Policy

Zephyr PR Tracker runs independent backend and frontend npm dependency audits in CI.

## CI policy

- CI runs on Node.js 20.
- Backend and frontend dependencies are audited separately.
- `high` and `critical` advisories fail the relevant job.
- `moderate`, `low`, and `info` findings are reported without failing.
- Network, registry, and audit-tool failures fail loudly.
- Audit steps must not use `continue-on-error`.

## Run locally

```bash
npm run audit:all
npm run audit:backend
npm run audit:frontend
```

Use npm's audit fix only after reviewing the dependency and lockfile changes:

```bash
npm --prefix backend audit fix
npm --prefix frontend audit fix
```

After lockfile or dependency updates, run:

```bash
npm run check:all
npm --prefix frontend test
```

## Temporary exceptions

An exception is appropriate only when no safe upgrade is available and the affected code path has a documented mitigation.

Exceptions are stored in [security/audit-exceptions.json](../security/audit-exceptions.json). Every entry must include:

- exact GitHub Advisory ID
- exact package name
- exact workspace: `backend` or `frontend`
- accountable owner
- rationale of at least 10 characters
- UTC expiry date in `YYYY-MM-DD` format

Wildcards and package-wide suppressions are rejected.

Example:

```json
{
  "version": 1,
  "exceptions": [
    {
      "workspace": "backend",
      "package": "example-pkg",
      "ghsa": "GHSA-1234-5678-9abc",
      "owner": "@platform-maintainers",
      "rationale": "Affected parser path is unused; upstream fix requires a reviewed major migration.",
      "expiresAt": "2026-12-31"
    }
  ]
}
```

CI fails expired exceptions. When npm no longer reports an excepted advisory, remove the stale entry.

## Secret handling

- Keep `.env`, `.env.local`, and `.env.test` files local.
- Never commit credentials or private keys.
- Use `AUTH_SECRET` for at least 32 characters of cryptographically random signing material.
- Use strong platform and club administrator passwords.
- Keep Razorpay secrets and webhook secrets only in backend/deployment variables.
- Rotate exposed secrets immediately and revoke the corresponding provider credentials.
