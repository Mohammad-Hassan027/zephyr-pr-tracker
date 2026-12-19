# Zephyr PR Tracker

Zephyr PR Tracker is a multi-club event and participation platform for registration, referral attribution, payment review, correction workflows, check-in, and reporting.

## Technology

| Area | Stack |
| --- | --- |
| Frontend | Next.js App Router, React, TypeScript, Tailwind CSS |
| Backend | Node.js, Express |
| Database | MongoDB, Mongoose |
| Payments | Razorpay test/live integration, MongoDB-backed webhook ledger |
| Notifications | MongoDB notification outbox with a durable worker |
| Deployment | Render Blueprint for the API, Vercel for the frontend |

## Repository layout

```text
frontend/   Next.js application and API proxy routes
backend/    Express API, Mongoose models, services, and tests
docs/       Runbooks and security documentation
scripts/    Deployment and dependency audit tools
render.yaml Canonical backend deployment blueprint
Procfile    Backward-compatible process entry
```

## Prerequisites

- Node.js 20 or newer
- npm
- MongoDB for the application
- Razorpay credentials only when testing or running payment flows
- SMTP settings only when using a real email provider

## Local setup

Install both workspaces from the repository root:

```bash
npm run install:all
```

Copy and edit the environment templates:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local
```

The backend requires `MONGO_URI`, `AUTH_SECRET`, `PLATFORM_ADMIN_PASSWORD`, and an allowed `CLIENT_ORIGIN`. A development configuration can use `EMAIL_PROVIDER=console`; payment credentials are optional until checkout is exercised.

Start the services in separate terminals:

```bash
npm run dev:backend
npm run dev:frontend
```

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:5000`
- Backend liveness: `http://localhost:5000/healthz`
- Backend readiness: `http://localhost:5000/readyz`

## Verification

Run repository checks:

```bash
npm run check:all
npm run audit:all
```

Run workspaces individually:

```bash
npm run check:backend
npm run check:frontend:types
npm run check:frontend:build
npm --prefix frontend test
```

The backend tests use MongoDB Memory Server and mock email services where configured; they do not require a live MongoDB Atlas account or SMTP server.

## Main user flows

### Participants

- Browse clubs at `/clubs`.
- Select a club and event at `/register/[clubSlug]`.
- Submit registration details and, when enabled, start payment checkout.
- Track a registration through a public status page using the issued access token.
- Resubmit an in-place registration if a reviewer requests corrections.

### Club administrators

- Sign in at `/login`.
- Manage events, PR members, registrations, and the club-wide review queue from `/admin`.
- Review audit history at `/admin/audit`.
- Check in approved participants at `/admin/check-in`.

### PR members

- Sign in at `/pr` with a referral code and PIN.
- Review submissions attributed to the member from `/pr/dashboard`.

### Platform administrators

- Use `/platform/clubs` to govern club activation and platform club records.

## API routing

The Next.js application is a backend-for-frontend boundary. Browser requests normally use `/api` routes on the frontend origin; server route handlers and rewrites forward authorized operations to the Express API.

The backend exposes the same API at `/api/*` and provides direct health probes at `/healthz` and `/readyz`. Payment webhooks are mounted at `/api/webhooks/razorpay` and must receive the raw request body.

See [ARCHITECTURE.md](ARCHITECTURE.md) for subsystem details.

## Environment variables

Use the committed templates as the source of truth:

- [Backend development template](backend/.env.example)
- [Backend test template](backend/.env.test.example)
- [Frontend local template](frontend/.env.local.example)
- [Frontend production template](frontend/.env.production.example)

Never commit real secrets. Set server-only credentials in the backend or deployment platform; do not place them in `NEXT_PUBLIC_*` variables.

## Deployment

The backend service is deployed from [render.yaml](render.yaml). The file defines the build, start command, health probe, and production environment contract.

The frontend is deployed to Vercel with `frontend` as the project root. Set `BACKEND_API_URL` to the absolute backend API URL, `NEXT_PUBLIC_API_URL=/api`, and `NEXT_PUBLIC_SITE_URL` to the canonical frontend origin.

Run `npm run check:deployment` after changing `render.yaml`, `Procfile`, package scripts, or environment templates.

Operational details:

- [Deployment catalog](DEPLOYMENT_CATALOG.md)
- [Payment runbook](docs/PAYMENT_RUNBOOK.md)
- [Security audit policy](docs/SECURITY_AUDIT.md)
- [Architecture](ARCHITECTURE.md)

## Presentation data

The presentation seeder creates or updates only records tagged for demonstration use:

```bash
cd backend
npm run seed
```

Configure the optional presentation values through `.presentation-credentials` or environment variables. Do not run the seeder against a production database without a deliberate review.

## Contributing

1. Create a focused branch.
2. Update or add tests beside the affected backend/frontend behavior.
3. Run the smallest relevant checks, then `npm run check:all`.
4. Run `npm run audit:all` before dependency or lockfile changes are merged.
5. Keep documentation synchronized with routes, environment variables, scripts, and deployment configuration.
