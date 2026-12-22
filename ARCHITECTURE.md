# Architecture

Zephyr PR Tracker has a Next.js frontend, an Express API, and MongoDB persistence. Next.js route handlers act as a backend-for-frontend (BFF) boundary for browser authentication and backend forwarding.

## Component diagram

```mermaid
flowchart TD
    Browser[Browser]
    Frontend[Next.js App Router]
    Proxy[API route handlers and rewrites]
    Backend[Express API]
    Mongo[(MongoDB)]
    Razorpay[Razorpay]
    Mail[SMTP or console email]

    Browser --> Frontend
    Frontend --> Proxy
    Proxy --> Backend
    Backend --> Mongo
    Backend --> Razorpay
    Backend --> Mail
```

## Repository boundaries

| Path | Responsibility |
| --- | --- |
| `frontend/app` | App Router pages, metadata routes, and browser-facing API handlers |
| `frontend/features` | Feature state and reusable client behavior |
| `frontend/lib` | API client, authentication, environment validation, and site URL helpers |
| `backend/routes` | Express HTTP route declarations |
| `backend/controllers` | HTTP request/response orchestration |
| `backend/services` | Registration, payment, email, duplicate, and notification business logic |
| `backend/repositories` | Persistence queries that are isolated from controllers |
| `backend/models` | Mongoose schemas and indexes |
| `backend/auth` | Identity, session, and token services |
| `backend/middleware` | Authentication, authorization, security, and error handling |

## Primary flows

### Registration

1. A participant chooses a club and event.
2. The frontend calls the registration API.
3. The backend validates event availability and duplicate risk.
4. The registration is stored with a lifecycle status and access state.
5. The status response is used to render or stream subsequent updates.

### Review

1. A club administrator or attributed PR member loads their review queue.
2. The reviewer approves, rejects, or requests corrections.
3. Approval reserves event capacity and assigns a registration number.
4. Rejection can release previously reserved capacity.
5. Audit and lifecycle history is persisted with the registration.

### Corrections

A correction request sets the registration to `needs_correction` and records a mandatory note. The participant resubmits through the status flow; the original registration is updated instead of creating a duplicate, and review may continue with the resubmitted status.

### Payments

Razorpay checkout creation and browser confirmation are not the financial source of truth. Incoming webhooks are verified using the raw request body, durably stored in MongoDB, and processed through a lease-based worker. Monotonic payment state transitions are applied only after verification.

### Notifications

Notification jobs are written to a MongoDB outbox and claimed by a polling worker. Email delivery failures are retried according to worker configuration. Local/test deployments may use console or mock email providers.

## Data model

Core Mongoose models include:

- `Club` - tenant, activation state, and administrator association
- `Event` - capacity, schedule, lifecycle, and approved-registration count
- `PRMember` - referral code and hashed PIN
- `Registration` - participant data, status, payment state, audit history, and access state
- `Counter` - atomic sequential registration-number generation
- `Payment` - provider order/payment state and reconciliation metadata
- `WebhookEvent` - webhook signature, deduplication, lease, and retry state
- `NotificationOutbox` - durable notification delivery records

## Authentication boundaries

- Club administrators use club-session HTTP-only cookies.
- PR members use PR-member session HTTP-only cookies.
- Platform administrators use the shared platform password configured by `PLATFORM_ADMIN_PASSWORD`.
- Participant status access uses a participant session or short-lived stream token.
- One-time SSE stream tokens are tracked in process memory; multi-instance deployments need sticky sessions or a shared store for strict single-use enforcement.
- Legacy query-string registration tokens are disabled through the production-safe default `ALLOW_LEGACY_QUERY_REGISTRATION_TOKEN=false`.

Authorization is enforced again by the Express API rather than being considered complete after a frontend proxy check.

## Concurrency invariants

- Event capacity is reserved atomically; approval must not exceed capacity.
- Releasing capacity for an already-approved registration must not make `approvedCount` negative.
- Registration-number assignment and state transitions run together using transaction and retry safeguards where MongoDB topology supports them.
- Webhook events are deduplicated and processed monotonically.
- Payment state and registration review state remain separate concerns.

## Health and readiness

- `GET /healthz` reports process liveness and does not require database access.
- `GET /readyz` reports configuration validity and MongoDB connectivity.
- `GET /api/healthz` and `GET /api/readyz` are frontend proxy variants.

Readiness failure is an HTTP `503` response. Health and readiness responses must remain uncached.

## Deployment topology

The backend is deployed as `zephyr-backend` from [render.yaml](render.yaml). The frontend is deployed separately to Vercel.

The frontend's server-side proxy requires `BACKEND_API_URL`; browser API calls use `NEXT_PUBLIC_API_URL`, typically `/api` in production. `NEXT_PUBLIC_SITE_URL` defines the canonical public origin.

## Development commands

| Task | Command |
| --- | --- |
| Install all workspaces | `npm run install:all` |
| Run backend | `npm run dev:backend` |
| Run frontend | `npm run dev:frontend` |
| Backend tests | `npm run check:backend` |
| Frontend types | `npm run check:frontend:types` |
| Frontend build | `npm run check:frontend:build` |
| Full validation | `npm run check:all` |
| Dependency audit | `npm run audit:all` |
| Deployment audit | `npm run check:deployment` |

Additional operational guidance is in [DEPLOYMENT_CATALOG.md](DEPLOYMENT_CATALOG.md), [docs/PAYMENT_RUNBOOK.md](docs/PAYMENT_RUNBOOK.md), and [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md).
