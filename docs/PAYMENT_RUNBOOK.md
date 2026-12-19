# Payment Runbook

This runbook covers Razorpay setup, webhook secret rotation, webhook retries, reconciliation, and operational checks.

## Source-of-truth model

- Browser checkout is only a client interaction signal.
- The Razorpay webhook is the authoritative payment event.
- `WebhookEvent` provides durable storage and deduplication.
- A verified captured or authorized event updates the payment state monotonically.
- Registration review state is separate from payment state.
- A reconciler may fetch current provider state when configured, but it must apply the same monotonic state rules.

## Local or staging setup

Copy [backend/.env.example](../backend/.env.example) to `backend/.env`, then configure:

```env
PAYMENT_PROVIDER=razorpay
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=rzp_test_replace_with_key_id
RAZORPAY_KEY_SECRET=replace_with_key_secret
RAZORPAY_WEBHOOK_SECRET=replace_with_webhook_secret
PAYMENT_WEBHOOK_TOLERANCE_SECONDS=300
PAYMENT_RECONCILIATION_ENABLED=true
PAYMENT_QUEUE_DRIVER=mongodb
NOTIFICATION_QUEUE_DRIVER=mongodb
```

Never commit real key or webhook values.

## Razorpay webhook

Register this endpoint in the Razorpay Dashboard:

```text
https://<backend-host>/api/webhooks/razorpay
```

At minimum, the active event set should include:

- `payment.authorized`
- `payment.captured`
- `payment.failed`
- `order.paid`
- `refund.created`
- `refund.failed`
- `payment.dispute.created`

Razorpay sends the webhook with `X-Razorpay-Signature`. The backend verifies that signature against the raw JSON body before parsing and processing the event.

## Readiness

Check:

```bash
curl -i https://<backend-host>/readyz
curl -i https://<backend-host>/api/payments/health
```

The ready response includes safe payment configuration flags such as provider, mode, credentials configured, webhook configured, and reconciliation enabled. It does not expose secrets.

## Webhook retry behavior

Incoming events are persisted before worker processing. A worker claims events with a lease, applies the provider event, and retries transient failures with backoff.

Inspect documents in the `webhookevents` collection for:

- `status`
- `attemptCount`
- `lastErrorSafe`
- `nextAttemptAt`
- `leaseExpiresAt`

Do not mark an event as signature-verified manually. Invalid signatures must be rejected or redelivered through Razorpay.

To retry a failed event after fixing the underlying issue, reset the worker fields and status in MongoDB:

```javascript
db.webhookevents.updateOne(
  { providerEventId: "<event-id>", status: "dead_letter" },
  {
    $set: {
      status: "received",
      nextAttemptAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      leaseExpiresAt: null
    }
  }
);
```

## Secret rotation

1. Put the existing webhook secret in `RAZORPAY_WEBHOOK_SECRET_PREVIOUS`.
2. Deploy and restart the backend.
3. Generate a new secret in Razorpay.
4. Set `RAZORPAY_WEBHOOK_SECRET` to the new secret and update the Razorpay endpoint.
5. Deploy again.
6. Keep the previous secret only for the webhook retry window.
7. Remove `RAZORPAY_WEBHOOK_SECRET_PREVIOUS` after retries are confirmed.

The provider validates signatures against the current and previous secret during the rotation window.

## Manual reconciliation

Use the club admin payment reconciliation queue or the authenticated reconciliation API when:

- a provider event was delayed or missing,
- a checkout state does not match Razorpay,
- a dead-letter event cannot be safely replayed,
- support needs an audited manual intervention.

Every manual reconciliation should record a reason and operator identity. The reconciler must still fetch provider state and apply a supported monotonic transition.

## Queue configuration

The default `mongodb` queue is appropriate for the built-in application topology. Do not select `bullmq` or `sqs` without implementing and configuring the corresponding external queue URL and worker contract.

Relevant variables include:

- `PAYMENT_RECONCILIATION_ENABLED`
- `PAYMENT_RECONCILIATION_INTERVAL_MS`
- `PAYMENT_RECONCILIATION_BACKLOG_THRESHOLD`
- `PAYMENT_QUEUE_DRIVER`
- `PAYMENT_WEBHOOK_MAX_ATTEMPTS`
- `NOTIFICATION_QUEUE_DRIVER`

## Incident checklist

1. Confirm the backend `/readyz` response.
2. Check payment configuration flags.
3. Check Razorpay delivery logs and response codes.
4. Search `WebhookEvent` by Razorpay event ID.
5. Inspect registration and `Payment` state separately.
6. Resolve the transient provider/configuration issue.
7. Replay or reconcile safely.
8. Verify the registration and notification outcomes.
