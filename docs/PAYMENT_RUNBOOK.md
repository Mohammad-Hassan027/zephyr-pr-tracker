# Payment Gateway & Webhook Reconciliation Runbook

This guide covers Razorpay Test Mode staging setup, webhook secret rotation, dead-letter replay, and manual reconciliation operations for **Zephyr PR Tracker**.

---

## 1. Architecture Summary

- **Browser Checkout is a UX signal only.** `POST /api/registrations/:id/payment/confirm-attempt` verifies the Razorpay callback signature using the `providerOrderId` stored in MongoDB and fetches the provider payment snapshot, but **never** marks a registration `paid` on its own.
- **Verified Webhooks are the financial source of truth.** `POST /api/webhooks/razorpay` is mounted before `express.json()` with `express.raw({ type: "application/json", limit: "256kb" })`, verifies `X-Razorpay-Signature` over the unmodified raw `Buffer`, deduplicates via `x-razorpay-event-id` (`WebhookEvent` unique index), stores the event durably, and returns `200` immediately.
- **Asynchronous Worker & Reconciliation.** Events are claimed atomically via lease locks (`lockedAt`, `lockedBy`, `leaseExpiresAt`), processed monotonically (`applyProviderEventToPayment`), and emails are queued **only after** the database transaction commits.
- **Separation of Concerns.** Capturing payment sets `registration.paymentState = "paid"` and `registration.paidAt`, while `registration.status` (`pending`, `approved`, etc.) remains controlled by organizer review.

---

## 2. Razorpay Test Mode Staging Setup

1. Log in to the [Razorpay Dashboard](https://dashboard.razorpay.com/) and switch the top toggle to **Test Mode**.
2. Go to **Account & Settings → API Keys → Generate Test Key**:
   - Copy **Key ID** (`rzp_test_...`) into backend `RAZORPAY_KEY_ID`.
   - Copy **Key Secret** into backend `RAZORPAY_KEY_SECRET`.
3. Configure **Backend Environment Variables** (Render / `.env`):
   ```env
   PAYMENT_PROVIDER=razorpay
   RAZORPAY_MODE=test
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxx
   RAZORPAY_WEBHOOK_SECRET=whsec_xxxxxxxxxxxx
   PAYMENT_WEBHOOK_TOLERANCE_SECONDS=300
   PAYMENT_RECONCILIATION_ENABLED=true
   PAYMENT_MANUAL_FALLBACK_ENABLED=true
   PAYMENT_QUEUE_DRIVER=mongodb
   ```
4. Register the Webhook Endpoint in **Razorpay Dashboard → Account & Settings → Webhooks → Add New Webhook**:
   - **Webhook URL**: `https://<your-backend-domain>/api/webhooks/razorpay` (HTTPS required in staging/production).
   - **Secret**: Generate a strong random secret and set it in `RAZORPAY_WEBHOOK_SECRET`.
   - **Active Events** (select all):
     - `payment.authorized`
     - `payment.captured`
     - `payment.failed`
     - `order.paid`
     - `refund.created`
     - `refund.failed`
     - `payment.dispute.created`
5. Verify readiness via:
   - `GET /readyz` (inspects `payment.configured`, `payment.webhookConfigured`, `payment.mode` without exposing secrets)
   - `GET /api/payments/health`

---

## 3. Production Queue Scaling Notes

The default built-in worker (`PAYMENT_QUEUE_DRIVER=mongodb`) claims `WebhookEvent` documents atomically with lease timeouts (`leaseExpiresAt`) and exponential backoff retries, making it safe for multiple worker instances on MongoDB Atlas replica sets.

For high-volume production bursts, connect an external queue (`bullmq` with Redis or AWS `sqs`) by setting `PAYMENT_QUEUE_DRIVER=bullmq` (`PAYMENT_QUEUE_REDIS_URL`) or `PAYMENT_QUEUE_DRIVER=sqs` (`PAYMENT_QUEUE_SQS_URL`) while keeping `WebhookEvent` in MongoDB as the durable idempotency ledger.

---

## 4. Webhook Secret Rotation (Zero Downtime)

1. Set the current `RAZORPAY_WEBHOOK_SECRET` value into `RAZORPAY_WEBHOOK_SECRET_PREVIOUS` on the backend service and deploy/restart.
2. Generate and save the new webhook secret in the Razorpay Dashboard, then update `RAZORPAY_WEBHOOK_SECRET` on the backend and redeploy.
3. During the Razorpay retry window (up to 24 hours), `RazorpayProvider.verifyWebhook` accepts signatures computed with either `RAZORPAY_WEBHOOK_SECRET` or `RAZORPAY_WEBHOOK_SECRET_PREVIOUS`.
4. After 24 hours, clear `RAZORPAY_WEBHOOK_SECRET_PREVIOUS` and redeploy.

---

## 5. Replaying Failed / Dead-Letter Webhooks & Manual Reconciliation

### Option A: Admin Dashboard / API Manual Reconciliation (Recommended)
1. Open the Club Admin Dashboard → **Razorpay Payments & Reconciliation Queue** (or query `GET /api/admin/payments/reconciliation-queue`).
2. Filter by `reconciliation_required`, `authorized`, `checkout_started`, or `failed`.
3. Click **Reconcile** and provide a mandatory audit reason (calls `POST /api/admin/payments/:id/reconcile`). This fetches authoritative order and payment state directly from Razorpay and applies the monotonic state transition.

### Option B: Replaying a Dead-Letter Webhook Event
1. Inspect dead-lettered events in MongoDB (`db.webhookevents.find({ status: "dead_letter" })`) and check `lastErrorSafe` and `payloadRedacted`.
2. Resolve the underlying transient/configuration issue (for example, missing key or temporary gateway outage).
3. Reset the event for worker pickup:
   ```js
   db.webhookevents.updateOne(
     { providerEventId: "evt_...", status: "dead_letter" },
     { $set: { status: "received", nextAttemptAt: new Date(), lockedAt: null, lockedBy: null, leaseExpiresAt: null } }
   );
   ```
   > **Note:** Never bypass `signatureVerified: true` — events with `signatureVerified: false` must be re-sent from the Razorpay Dashboard webhook delivery logs instead.
