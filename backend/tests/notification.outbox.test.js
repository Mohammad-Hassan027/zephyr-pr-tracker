import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { app } from "../server.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import PRMember from "../models/PRMember.js";
import NotificationOutbox from "../models/NotificationOutbox.js";
import { createSessionToken } from "../utils/auth.js";
import { registrationReviewService } from "../services/registrations/registration-review.service.js";
import { emailService } from "../services/email/email.service.js";
import { MockProvider } from "../services/email/providers/mock.provider.js";
import {
  NotificationOutboxWorker,
  notificationOutboxWorker,
} from "../services/email/notification-outbox.service.js";
import { notificationQueue } from "../services/email/notification-queue.service.js";

test("Durable MongoDB Notification Outbox & Worker Suite", async (t) => {
  let replSet;
  let server;
  let baseUrl;
  let mockProvider;

  t.before(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    await mongoose.connect(replSet.getUri());
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

    mockProvider = new MockProvider();
    emailService.setProvider(mockProvider);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  t.after(async () => {
    await notificationOutboxWorker.shutdown({ drainTimeoutMs: 1000 });
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  t.beforeEach(async () => {
    mockProvider.clear();
    mockProvider.setShouldFail(false);
    notificationQueue.clear();
    notificationOutboxWorker.isShuttingDown = false;
    await NotificationOutbox.deleteMany({});
    await Registration.deleteMany({});
    await Event.deleteMany({});
    await Club.deleteMany({});
  });

  await t.test("1. Durable enqueue after commit & zero outbox records on failed transaction", async () => {
    const club = await Club.create({
      name: "Outbox Alpha",
      slug: "outbox-alpha",
      email: "alpha-outbox@example.com",
      passwordHash: "hash123",
      status: "approved",
    });

    // Event already at capacity (1/1) -> approval will fail inside transaction
    const fullEvent = await Event.create({
      name: "Full Event",
      slug: "full-event",
      club: club._id,
      capacity: 1,
      approvedCount: 1,
      status: "open",
      date: new Date(Date.now() + 86400_000),
    });

    const regFail = await Registration.create({
      studentName: "Blocked User",
      studentEmail: "blocked@example.com",
      event: fullEvent._id,
      club: club._id,
      status: "pending",
    });

    await assert.rejects(() =>
      registrationReviewService.approveRegistration({
        id: regFail._id.toString(),
        auth: { role: "club", clubId: club._id.toString() },
      }),
    );

    const countAfterFail = await NotificationOutbox.countDocuments({});
    assert.equal(countAfterFail, 0, "Failed transaction must not create durable outbox records");

    // Now open event -> approval commits -> durable outbox created & delivered
    const openEvent = await Event.create({
      name: "Open Event",
      slug: "open-event",
      club: club._id,
      capacity: 10,
      approvedCount: 0,
      status: "open",
      date: new Date(Date.now() + 86400_000),
    });
    const regOk = await Registration.create({
      studentName: "Success User",
      studentEmail: "success@example.com",
      event: openEvent._id,
      club: club._id,
      status: "pending",
    });

    await registrationReviewService.approveRegistration({
      id: regOk._id.toString(),
      auth: { role: "club", clubId: club._id.toString() },
    });

    await notificationQueue.drain();

    const outboxDocs = await NotificationOutbox.find({ entityId: regOk._id.toString() }).lean();
    assert.equal(outboxDocs.length, 1);
    assert.equal(outboxDocs[0].status, "sent");
    assert.equal(outboxDocs[0].eventType, "registration_approved");
    assert.equal(String(outboxDocs[0].clubId), String(club._id));
    assert.ok(outboxDocs[0].providerMessageId);
  });

  await t.test("2. Deduplication by dedupKey prevents duplicate outbox records", async () => {
    const first = await notificationOutboxWorker.enqueue({
      entityType: "registration",
      entityId: "reg_dedup_1",
      eventType: "registration_approved",
      recipient: "dedup@example.com",
      dedupKey: "registration:reg_dedup_1:approved",
      payload: { subject: "Approved", html: "<p>Approved</p>", text: "Approved" },
      nudgeWorker: false,
    });
    assert.equal(first.enqueued, true);

    const second = await notificationOutboxWorker.enqueue({
      entityType: "registration",
      entityId: "reg_dedup_1",
      eventType: "registration_approved",
      recipient: "dedup@example.com",
      dedupKey: "registration:reg_dedup_1:approved",
      payload: { subject: "Approved", html: "<p>Approved</p>", text: "Approved" },
      nudgeWorker: false,
    });
    assert.equal(second.enqueued, false);
    assert.equal(second.reason, "duplicate_suppressed");

    const count = await NotificationOutbox.countDocuments({
      dedupKey: "registration:reg_dedup_1:approved",
    });
    assert.equal(count, 1);
  });

  await t.test("3. Atomic worker claiming prevents concurrent duplicate sends", async () => {
    await notificationOutboxWorker.enqueue({
      entityType: "registration",
      entityId: "reg_atomic_1",
      eventType: "registration_approved",
      recipient: "atomic@example.com",
      dedupKey: "registration:reg_atomic_1:approved",
      payload: { subject: "Atomic", html: "<p>Atomic</p>", text: "Atomic" },
      nudgeWorker: false,
    });

    const worker1 = new NotificationOutboxWorker({ workerId: "worker_1", provider: mockProvider });
    const worker2 = new NotificationOutboxWorker({ workerId: "worker_2", provider: mockProvider });

    const [claim1, claim2] = await Promise.all([
      worker1.claimNext(),
      worker2.claimNext(),
    ]);

    const claims = [claim1, claim2].filter(Boolean);
    assert.equal(claims.length, 1, "Exactly one worker may claim a single outbox document");
    assert.equal(claims[0].attempts, 1);
    assert.equal(claims[0].status, "processing");
  });

  await t.test("4. Lease expiry recovery allows healthy worker to reclaim and deliver stalled item", async () => {
    const expiredDoc = await NotificationOutbox.create({
      entityType: "registration",
      entityId: "reg_lease_1",
      eventType: "registration_approved",
      recipient: ["lease@example.com"],
      dedupKey: "registration:reg_lease_1:approved",
      payload: { subject: "Recovered", html: "<p>Recovered</p>", text: "Recovered" },
      status: "processing",
      attempts: 1,
      maxAttempts: 5,
      lockedAt: new Date(Date.now() - 120_000),
      lockedBy: "crashed_worker_pid",
      leaseExpiresAt: new Date(Date.now() - 60_000),
      nextAttemptAt: new Date(Date.now() - 120_000),
    });

    const recoveryWorker = new NotificationOutboxWorker({
      workerId: "recovery_worker",
      provider: mockProvider,
    });
    const outcome = await recoveryWorker.processNext();
    assert.equal(outcome.status, "sent");

    const updated = await NotificationOutbox.findById(expiredDoc._id);
    assert.equal(updated.status, "sent");
    assert.equal(updated.attempts, 2);
    assert.equal(updated.lockedBy, null);
    assert.equal(updated.leaseExpiresAt, null);
    assert.equal(mockProvider.findEmailsByRecipient("lease@example.com").length, 1);
  });

  await t.test("5. Exponential retry backoff, secret scrubbing, and dead-letter transition", async () => {
    const failingProvider = new MockProvider();
    failingProvider.setShouldFail(true, "SMTP auth failed with Bearer secret_abc_123");

    const enq = await notificationOutboxWorker.enqueue({
      entityType: "payment",
      entityId: "pay_retry_1",
      eventType: "payment_captured",
      recipient: "retry@example.com",
      dedupKey: "payment:pay_retry_1:captured",
      payload: { subject: "Payment", html: "<p>Payment</p>", text: "Payment" },
      maxAttempts: 3,
      nudgeWorker: false,
    });

    const worker = new NotificationOutboxWorker({ provider: failingProvider });

    // Attempt 1 -> failed with backoff
    const res1 = await worker.processNext({ baseRetryDelayMs: 50 });
    assert.equal(res1.status, "failed");
    const doc1 = await NotificationOutbox.findById(enq.id);
    assert.equal(doc1.status, "failed");
    assert.equal(doc1.attempts, 1);
    assert.equal(doc1.lastErrorSafe.includes("secret_abc_123"), false);
    assert.ok(doc1.lastErrorSafe.includes("[REDACTED]"));

    // Fast-forward nextAttemptAt and run Attempt 2 -> failed with 2x backoff
    await NotificationOutbox.updateOne({ _id: enq.id }, { $set: { nextAttemptAt: new Date(Date.now() - 10) } });
    const res2 = await worker.processNext({ baseRetryDelayMs: 50 });
    assert.equal(res2.status, "failed");
    const doc2 = await NotificationOutbox.findById(enq.id);
    assert.equal(doc2.attempts, 2);

    // Attempt 3 (maxAttempts=3) -> dead_letter
    await NotificationOutbox.updateOne({ _id: enq.id }, { $set: { nextAttemptAt: new Date(Date.now() - 10) } });
    const res3 = await worker.processNext({ baseRetryDelayMs: 50 });
    assert.equal(res3.status, "dead_letter");
    const doc3 = await NotificationOutbox.findById(enq.id);
    assert.equal(doc3.status, "dead_letter");
    assert.equal(doc3.attempts, 3);
    assert.ok(doc3.auditHistory.some((h) => h.action === "dead_lettered"));
  });

  await t.test("6. Admin monitoring, tenant isolation, safe payload redaction, and manual retry", async () => {
    const clubA = await Club.create({
      name: "Admin Club A",
      slug: "admin-club-a",
      email: "cluba@example.com",
      passwordHash: "hash1",
      status: "approved",
    });
    const clubB = await Club.create({
      name: "Admin Club B",
      slug: "admin-club-b",
      email: "clubb@example.com",
      passwordHash: "hash2",
      status: "approved",
    });

    await PRMember.create({
      name: "PR One",
      code: "PR1",
      passwordHash: "hash_pr1",
      club: clubA._id,
    });

    const tokenA = createSessionToken({ role: "club", clubId: clubA._id.toString(), clubSlug: clubA.slug });
    const tokenB = createSessionToken({ role: "club", clubId: clubB._id.toString(), clubSlug: clubB.slug });
    const prToken = createSessionToken({ role: "pr", clubId: clubA._id.toString(), code: "PR1" });

    const dlqItem = await NotificationOutbox.create({
      clubId: clubA._id,
      entityType: "registration",
      entityId: "reg_dlq_a",
      eventType: "registration_approved",
      recipient: ["alice.student@example.com"],
      dedupKey: "registration:reg_dlq_a:approved",
      payload: {
        subject: "Secret Body Subject",
        html: "<p>PRIVATE_EMAIL_BODY_CONTENT #token=raw_secret_tok</p>",
        text: "PRIVATE_EMAIL_BODY_CONTENT",
      },
      status: "dead_letter",
      attempts: 5,
      maxAttempts: 5,
      lastErrorSafe: "SMTP server refused connection",
    });

    // Unauthenticated -> 401; PR member -> 403
    const unauth = await fetch(`${baseUrl}/api/admin/notifications/outbox`);
    assert.equal(unauth.status, 401);
    const prRes = await fetch(`${baseUrl}/api/admin/notifications/outbox`, {
      headers: { Authorization: `Bearer ${prToken}` },
    });
    assert.equal(prRes.status, 403);

    // Club A sees masked recipient, counts, safe error, and NO email body/tokens
    const listA = await fetch(`${baseUrl}/api/admin/notifications/outbox`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(listA.status, 200);
    const bodyA = await listA.json();
    assert.equal(bodyA.counts.dead_letter, 1);
    assert.equal(bodyA.items.length, 1);
    assert.equal(bodyA.items[0].recipientMasked[0], "al***@example.com");
    const serialized = JSON.stringify(bodyA);
    assert.equal(serialized.includes("PRIVATE_EMAIL_BODY_CONTENT"), false);
    assert.equal(serialized.includes("raw_secret_tok"), false);
    assert.equal(serialized.includes("alice.student@example.com"), false);

    // Tenant isolation: Club B sees 0 items and gets 403 on retrying Club A's item
    const listB = await fetch(`${baseUrl}/api/admin/notifications/outbox`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const bodyB = await listB.json();
    assert.equal(bodyB.items.length, 0);
    assert.equal(bodyB.counts.dead_letter, 0);

    const crossRetry = await fetch(`${baseUrl}/api/admin/notifications/outbox/${dlqItem._id}/retry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ reason: "Cross-tenant attempt" }),
    });
    assert.equal(crossRetry.status, 403);

    // Club A retries DLQ item -> moves back to pending -> worker delivers it
    const retryRes = await fetch(`${baseUrl}/api/admin/notifications/outbox/${dlqItem._id}/retry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ reason: "SMTP restored" }),
    });
    assert.equal(retryRes.status, 200);
    const retryBody = await retryRes.json();
    assert.equal(retryBody.item.status, "pending");

    await notificationQueue.drain();
    const delivered = await NotificationOutbox.findById(dlqItem._id);
    assert.equal(delivered.status, "sent");
    assert.ok(delivered.auditHistory.some((h) => h.action === "manual_retry" && h.note === "SMTP restored"));
  });

  await t.test("7. Restart recovery simulation, graceful shutdown, and /readyz visibility", async () => {
    // Enqueue without processing (simulate process crash before delivery)
    await notificationOutboxWorker.enqueue({
      entityType: "registration",
      entityId: "reg_restart_1",
      eventType: "qr_entry_pass_generated",
      recipient: "restart@example.com",
      dedupKey: "registration:reg_restart_1:qr",
      payload: { subject: "Restart Pass", html: "<p>Pass</p>", text: "Pass" },
      nudgeWorker: false,
    });

    // Simulate newly booted worker instance after restart
    const restartedWorker = new NotificationOutboxWorker({
      workerId: "restarted_worker",
      provider: mockProvider,
    });
    const processed = await restartedWorker.processAvailable();
    assert.equal(processed, 1);
    assert.equal(mockProvider.findEmailsByRecipient("restart@example.com").length, 1);

    // Graceful shutdown stops new claims
    await restartedWorker.shutdown({ drainTimeoutMs: 500 });
    assert.equal(restartedWorker.isShuttingDown, true);
    assert.equal(await restartedWorker.claimNext(), null);

    // /readyz exposes safe notification worker state
    const readyRes = await fetch(`${baseUrl}/readyz`);
    const readyBody = await readyRes.json();
    assert.equal(readyRes.status, 200);
    assert.equal(readyBody.notifications.mode, "durable");
  });
});
