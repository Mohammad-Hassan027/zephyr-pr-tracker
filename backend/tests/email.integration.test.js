import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import PRMember from "../models/PRMember.js";
import NotificationOutbox from "../models/NotificationOutbox.js";
import { registrationService } from "../services/registrations/registration.service.js";
import { registrationReviewService } from "../services/registrations/registration-review.service.js";
import checkInService from "../services/registrations/check-in.service.js";
import { emailService } from "../services/email/email.service.js";
import { MockProvider } from "../services/email/providers/mock.provider.js";
import { notificationQueue } from "../services/email/notification-queue.service.js";

test("Email Integration & Workflow Trigger Suite", async (t) => {
  let replSet;
  let mockProvider;

  const cloudinaryEnv = {
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
  };

  const createTestClub = (name, slug) => {
    return Club.create({
      name,
      slug,
      email: `${slug}@zephyr.local`,
      passwordHash: "dummy-password-hash-1234567890",
    });
  };

  t.before(async () => {
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;

    mockProvider = new MockProvider();
    emailService.setProvider(mockProvider);

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    await mongoose.connect(replSet.getUri());
  });

  t.after(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();

    if (cloudinaryEnv.CLOUDINARY_CLOUD_NAME) process.env.CLOUDINARY_CLOUD_NAME = cloudinaryEnv.CLOUDINARY_CLOUD_NAME;
    if (cloudinaryEnv.CLOUDINARY_API_KEY) process.env.CLOUDINARY_API_KEY = cloudinaryEnv.CLOUDINARY_API_KEY;
    if (cloudinaryEnv.CLOUDINARY_API_SECRET) process.env.CLOUDINARY_API_SECRET = cloudinaryEnv.CLOUDINARY_API_SECRET;
  });

  t.beforeEach(async () => {
    mockProvider.clear();
    mockProvider.setShouldFail(false);
    notificationQueue.clear();
    await Registration.deleteMany({});
    await Event.deleteMany({});
    await Club.deleteMany({});
    await PRMember.deleteMany({});
    await NotificationOutbox.deleteMany({});
  });

  await t.test("1. Registration Submission triggers registration_submitted email", async () => {
    const club = await createTestClub("Robotics Club", "robotics");
    const event = await Event.create({
      name: "RoboWars 2026",
      slug: "robowars-2026",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
      fee: 200,
      capacity: 50,
    });

    const result = await registrationService.createRegistration({
      studentName: "Nikola Tesla",
      studentEmail: "tesla@example.com",
      studentPhone: "9876543210",
      college: "Invention Tech",
      amount: 200,
      utr: "UTR12345678",
      eventSlug: event.slug,
      clubSlug: club.slug,
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/zephyr-payments/test_ss.jpg",
      paymentScreenshotPublicId: "zephyr-payments/test_ss",
    });

    assert.ok(result.id);
    assert.strictEqual(result.status, "pending");

    // Wait for queue to flush
    await notificationQueue.drain();

    assert.strictEqual(mockProvider.sentEmails.length, 1);
    const sent = mockProvider.sentEmails[0];
    assert.strictEqual(sent.to, "tesla@example.com");
    assert.ok(sent.subject.includes("RoboWars 2026"));
    assert.ok(sent.html.includes("Nikola Tesla"));
    assert.ok(sent.html.includes("Pending Verification"));
    assert.ok(sent.html.includes(result.id));
    assert.ok(result.accessToken, "Registration should return raw accessToken");
    assert.ok(sent.html.includes(result.accessToken));
    assert.ok(sent.html.includes(`#token=${result.accessToken}`));
    assert.ok(sent.html.includes("What happens next?"));
  });

  await t.test("2. Approval triggers registration_approved email and capacity alert when threshold met", async () => {
    const club = await createTestClub("AI Society", "ai-soc");
    const event = await Event.create({
      name: "ML Summit",
      slug: "ml-summit",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
      fee: 100,
      capacity: 5,
      approvedCount: 3, // 3/5 = 60%, approving next reaches 4/5 = 80% (triggers capacity alert)
    });

    const reg = await Registration.create({
      studentName: "Grace Hopper",
      studentEmail: "hopper@example.com",
      amount: 100,
      event: event._id,
      club: club._id,
      status: "pending",
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/ss.jpg",
      paymentScreenshotPublicId: "zephyr-payments/ss_hopper",
    });

    const auth = {
      role: "club",
      clubId: club._id.toString(),
      email: "organizer@ai-soc.org",
    };

    const approveRes = await registrationReviewService.approveRegistration({
      id: reg._id.toString(),
      auth,
    });

    assert.strictEqual(approveRes.ok, true);
    assert.ok(approveRes.regNo);

    await notificationQueue.drain();

    // Attendee approval email + capacity alert email to admin
    const attendeeEmail = mockProvider.findEmailsByRecipient("hopper@example.com")[0];
    assert.ok(attendeeEmail);
    assert.ok(attendeeEmail.subject.includes("Confirmed: Your Registration"));
    assert.ok(attendeeEmail.html.includes(approveRes.regNo));
    assert.ok(attendeeEmail.html.includes("ML Summit"));

    const adminEmail = mockProvider.findEmailsByRecipient("organizer@ai-soc.org")[0];
    assert.ok(adminEmail);
    assert.ok(adminEmail.subject.includes("Capacity Warning"));
    assert.ok(adminEmail.html.includes("80%"));
  });

  await t.test("3. Correction request triggers correction_requested email with note", async () => {
    const club = await createTestClub("Web Devs", "web-devs");
    const event = await Event.create({
      name: "React Workshop",
      slug: "react-workshop",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
    });

    const reg = await Registration.create({
      studentName: "Linus Torvalds",
      studentEmail: "linus@example.com",
      event: event._id,
      club: club._id,
      status: "pending",
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/ss.jpg",
      paymentScreenshotPublicId: "zephyr-payments/ss_linus",
    });

    const auth = {
      role: "club",
      clubId: club._id.toString(),
    };

    const correctionNote = "The UTR number is blurry. Please provide a clear screenshot.";
    const result = await registrationReviewService.requestCorrection({
      id: reg._id.toString(),
      note: correctionNote,
      auth,
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.data.status, "needs_correction");

    await notificationQueue.drain();

    assert.strictEqual(mockProvider.sentEmails.length, 1);
    const sent = mockProvider.sentEmails[0];
    assert.strictEqual(sent.to, "linus@example.com");
    assert.ok(sent.subject.includes("Action Required"));
    assert.ok(sent.html.includes(correctionNote));
  });

  await t.test("4. Rejection triggers registration_rejected email with reason", async () => {
    const club = await createTestClub("CyberSec Club", "cybersec");
    const event = await Event.create({
      name: "CTF 2026",
      slug: "ctf-2026",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
    });

    const reg = await Registration.create({
      studentName: "Ken Thompson",
      studentEmail: "ken@example.com",
      event: event._id,
      club: club._id,
      status: "pending",
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/ss.jpg",
      paymentScreenshotPublicId: "zephyr-payments/ss_ken",
    });

    const auth = {
      role: "club",
      clubId: club._id.toString(),
    };

    const reason = "Payment transaction ID not found on bank statement.";
    const result = await registrationReviewService.rejectRegistration({
      id: reg._id.toString(),
      reason,
      auth,
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.status, "rejected");

    await notificationQueue.drain();

    assert.strictEqual(mockProvider.sentEmails.length, 1);
    const sent = mockProvider.sentEmails[0];
    assert.strictEqual(sent.to, "ken@example.com");
    assert.ok(sent.subject.includes("Registration Update"));
    assert.ok(sent.html.includes(reason));
  });

  await t.test("5. Provider failure is isolated and does not break database transaction or handler", async () => {
    mockProvider.setShouldFail(true, "SMTP Server Unreachable");

    const club = await createTestClub("Physics Club", "physics");
    const event = await Event.create({
      name: "Quantum Day",
      slug: "quantum-day",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
    });

    const reg = await Registration.create({
      studentName: "Richard Feynman",
      studentEmail: "feynman@example.com",
      event: event._id,
      club: club._id,
      status: "pending",
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/ss.jpg",
      paymentScreenshotPublicId: "zephyr-payments/ss_feynman",
    });

    const auth = {
      role: "club",
      clubId: club._id.toString(),
    };

    // Approval succeeds even though email provider will fail asynchronously
    const approveRes = await registrationReviewService.approveRegistration({
      id: reg._id.toString(),
      auth,
    });

    assert.strictEqual(approveRes.ok, true);
    assert.strictEqual(approveRes.data.status, "approved");

    await notificationQueue.drain();

    const history = notificationQueue.getHistory();
    assert.ok(history.length > 0);
    // Queue caught provider failure without crashing
    assert.strictEqual(history[history.length - 1].result.ok, false);
    assert.strictEqual(history[history.length - 1].result.error, "SMTP Server Unreachable");

    // Verify DB update persisted despite email error
    const updated = await Registration.findById(reg._id);
    assert.strictEqual(updated.status, "approved");
  });

  await t.test("6. First QR pass generation triggers qr_entry_pass_generated email without exposing tokens", async () => {
    const club = await createTestClub("Pass Club", "pass-club");
    const event = await Event.create({
      name: "Pass Summit",
      slug: "pass-summit",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
    });

    const createRes = await registrationService.createRegistration({
      studentName: "Ada Lovelace",
      studentEmail: "ada@example.com",
      studentPhone: "9876543210",
      college: "Analytical Tech",
      amount: 0,
      eventSlug: event.slug,
      clubSlug: club.slug,
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/zephyr-payments/ada_ss.jpg",
      paymentScreenshotPublicId: "zephyr-payments/ada_ss",
    });
    await notificationQueue.drain();
    mockProvider.clear();

    await registrationReviewService.approveRegistration({
      id: createRes.id,
      auth: { role: "club", clubId: club._id.toString() },
    });
    await notificationQueue.drain();
    mockProvider.clear();

    const passRes = await checkInService.getEntryPassForRegistration(
      createRes.id,
      createRes.accessToken,
    );
    assert.strictEqual(passRes.ok, true);
    assert.ok(passRes.token);
    assert.ok(passRes.qrCodeDataUrl.startsWith("data:image/png;base64,"));

    await notificationQueue.drain();

    assert.strictEqual(mockProvider.sentEmails.length, 1);
    const sent = mockProvider.sentEmails[0];
    assert.strictEqual(sent.to, "ada@example.com");
    assert.ok(sent.subject.includes("Your Entry Pass for Pass Summit"));
    assert.ok(sent.html.includes(passRes.pass.regNo));
    // Must never embed QR JWT or raw registration accessToken in QR pass email
    assert.strictEqual(sent.html.includes(passRes.token), false);
    assert.strictEqual(sent.html.includes(createRes.accessToken), false);
    assert.strictEqual(sent.html.includes("#token="), false);

    const updatedReg = await Registration.findById(createRes.id);
    assert.ok(updatedReg.qrPassIssuedAt instanceof Date);
    assert.ok(updatedReg.qrPassNotificationSentAt instanceof Date);
  });

  await t.test("7. Repeated and concurrent QR pass retrievals do not enqueue duplicate emails", async () => {
    const club = await createTestClub("Repeat Pass Club", "repeat-pass-club");
    const event = await Event.create({
      name: "Repeat Pass Event",
      slug: "repeat-pass-event",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
    });

    const reg = await Registration.create({
      studentName: "Alan Turing",
      studentEmail: "turing@example.com",
      event: event._id,
      club: club._id,
      status: "approved",
      regNo: "REG-9001",
    });

    // Simulate concurrent initial retrievals (e.g. double refresh)
    const [p1, p2] = await Promise.all([
      checkInService.getEntryPassForRegistration(reg._id.toString()),
      checkInService.getEntryPassForRegistration(reg._id.toString()),
    ]);
    assert.strictEqual(p1.ok, true);
    assert.strictEqual(p2.ok, true);
    await notificationQueue.drain();
    assert.strictEqual(mockProvider.sentEmails.length, 1);

    // Clear in-memory dedupCache to simulate server restart / TTL expiry and fetch again
    notificationQueue.clear();
    const p3 = await checkInService.getEntryPassForRegistration(reg._id.toString());
    assert.strictEqual(p3.ok, true);
    await notificationQueue.drain();
    assert.strictEqual(mockProvider.sentEmails.length, 1, "DB flag must prevent duplicate QR pass email");
  });

  await t.test("8. Email provider failure during QR pass generation does not block pass issuance", async () => {
    mockProvider.setShouldFail(true, "SMTP Timeout");
    const club = await createTestClub("Resilient Pass Club", "resilient-pass");
    const event = await Event.create({
      name: "Resilient Conf",
      slug: "resilient-conf",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
    });

    const reg = await Registration.create({
      studentName: "Katherine Johnson",
      studentEmail: "kj@example.com",
      event: event._id,
      club: club._id,
      status: "approved",
      regNo: "REG-9002",
    });

    const passRes = await checkInService.getEntryPassForRegistration(reg._id.toString());
    assert.strictEqual(passRes.ok, true);
    assert.ok(passRes.qrCodeDataUrl);
    await notificationQueue.drain();

    const updated = await Registration.findById(reg._id);
    assert.ok(updated.qrPassIssuedAt);
    assert.ok(updated.qrPassNotificationSentAt);
  });

  await t.test("9. Capacity alerts fall back to club.email when auth.email is absent and bulk approvals skip already-approved", async () => {
    const club = await createTestClub("Fallback Alert Club", "fallback-alert");
    const event = await Event.create({
      name: "Tiny Workshop",
      slug: "tiny-workshop",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
      capacity: 2,
      approvedCount: 0,
    });

    const r1 = await Registration.create({
      studentName: "User One",
      studentEmail: "u1@example.com",
      event: event._id,
      club: club._id,
      status: "pending",
    });
    const r2 = await Registration.create({
      studentName: "User Two",
      studentEmail: "u2@example.com",
      event: event._id,
      club: club._id,
      status: "pending",
    });

    // Bulk approve with auth lacking .email -> must still notify club.email (fallback-alert@zephyr.local)
    const bulkRes = await registrationReviewService.bulkApproveRegistrations({
      ids: [r1._id.toString(), r2._id.toString()],
      auth: { role: "club", clubId: club._id.toString() },
    });
    assert.strictEqual(bulkRes.processed, 2);
    await notificationQueue.drain();

    assert.strictEqual(mockProvider.findEmailsByRecipient("u1@example.com").length, 1);
    assert.strictEqual(mockProvider.findEmailsByRecipient("u2@example.com").length, 1);
    const clubAlerts = mockProvider.findEmailsByRecipient("fallback-alert@zephyr.local");
    assert.strictEqual(clubAlerts.length, 1);
    assert.ok(clubAlerts[0].subject.includes("Capacity Reached"));

    // Re-running bulkApprove on already-approved IDs must NOT re-send approval emails
    mockProvider.clear();
    notificationQueue.clear();
    const repeatBulk = await registrationReviewService.bulkApproveRegistrations({
      ids: [r1._id.toString()],
      auth: { role: "club", clubId: club._id.toString() },
    });
    assert.strictEqual(repeatBulk.processed, 1);
    await notificationQueue.drain();
    assert.strictEqual(mockProvider.sentEmails.length, 0);
  });

  await t.test("10. Resubmission, waitlist promotion, and cancellation emails dispatch post-commit with safe URLs", async () => {
    const club = await createTestClub("Workflow Mail Club", "workflow-mail");
    const event = await Event.create({
      name: "Mail Flow Event",
      slug: "mail-flow-event",
      club: club._id,
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "open",
      fee: 100,
      capacity: 1,
      waitlistEnabled: true,
    });
    const auth = { role: "club", clubId: club._id.toString(), email: "admin@workflow.local" };

    // First participant submits -> correction requested -> resubmits -> approved
    const sub1 = await registrationService.createRegistration({
      studentName: "First User",
      studentEmail: "first@example.com",
      studentPhone: "9876543210",
      college: "Tech U",
      amount: 100,
      utr: "UTR111",
      eventSlug: event.slug,
      clubSlug: club.slug,
      paymentScreenshot: "https://res.cloudinary.com/demo/image/upload/v1/zephyr-payments/m1.png",
      paymentScreenshotPublicId: "zephyr-payments/m1",
    });

    await registrationReviewService.requestCorrection({
      id: sub1.id,
      note: "Upload clearer proof",
      auth,
    });
    await registrationService.resubmitRegistration(
      sub1.id,
      { utr: "UTR222", amount: 100 },
      sub1.accessToken,
    );
    await registrationReviewService.approveRegistration({ id: sub1.id, auth });
    await notificationQueue.drain();

    assert.strictEqual(
      mockProvider.findEmailsByRecipient("first@example.com").filter((m) => m.subject.includes("Resubmitted")).length,
      1,
    );

    // Second participant joins waitlist -> first cancels -> second is promoted & first gets cancellation email
    mockProvider.clear();
    const sub2 = await registrationService.createRegistration({
      studentName: "Waitlist User",
      studentEmail: "waitlist@example.com",
      studentPhone: "9876543211",
      college: "Tech U",
      amount: 100,
      eventSlug: event.slug,
      clubSlug: club.slug,
      joinWaitlist: true,
    });
    assert.strictEqual(sub2.status, "waitlisted");

    await registrationReviewService.cancelRegistration({
      id: sub1.id,
      reason: "Schedule conflict",
      auth,
    });
    await notificationQueue.drain();

    const cancelMails = mockProvider
      .findEmailsByRecipient("first@example.com")
      .filter((m) => m.subject.includes("Cancellation Notice"));
    assert.strictEqual(cancelMails.length, 1);
    assert.ok(cancelMails[0].subject.includes("Cancellation Notice"));
    assert.strictEqual(cancelMails[0].html.includes("#token="), false);

    const waitlistConfirmMails = mockProvider
      .findEmailsByRecipient("waitlist@example.com")
      .filter((m) => m.subject.includes("Waitlist Confirmed"));
    assert.strictEqual(waitlistConfirmMails.length, 1);

    const promoMails = mockProvider
      .findEmailsByRecipient("waitlist@example.com")
      .filter((m) => m.subject.includes("Off the Waitlist"));
    assert.strictEqual(promoMails.length, 1);
    assert.strictEqual(promoMails[0].html.includes("#token="), false);
  });
});