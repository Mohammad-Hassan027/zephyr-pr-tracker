import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import registrationRoutes from "../routes/registrations.js";
import paymentRoutes from "../routes/payment.routes.js";
import errorHandler from "../middleware/errorHandler.js";
import { createSessionToken } from "../utils/auth.js";
import { registrationService } from "../services/registrations/registration.service.js";
import { emailService } from "../services/email/email.service.js";
import { MockProvider } from "../services/email/providers/mock.provider.js";
import { notificationQueue } from "../services/email/notification-queue.service.js";
import {
  PARTICIPANT_SESSION_COOKIE,
  clearConsumedStreamTokens,
  issueParticipantSessionToken,
  issueStreamToken,
} from "../utils/registration-access.js";

test("Participant Registration Access Token & Session Security Suite", async (t) => {
  let replSet;
  let server;
  let baseUrl;

  t.before(async () => {
    emailService.setProvider(new MockProvider());

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    await mongoose.connect(replSet.getUri());
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

    const app = express();
    app.use(express.json());
    app.use("/api/registrations", registrationRoutes);
    app.use("/api", paymentRoutes);
    app.use(errorHandler);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api`;
  });

  t.after(async () => {
    await notificationQueue.drain().catch(() => {});
    if (server) {
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  t.beforeEach(async () => {
    await notificationQueue.drain().catch(() => {});
    clearConsumedStreamTokens();
    delete process.env.ALLOW_LEGACY_QUERY_REGISTRATION_TOKEN;
    await Registration.deleteMany({});
    await Event.deleteMany({});
    await Club.deleteMany({});
  });

  function createSampleRegistration({ studentName, studentEmail, studentPhone, college, eventSlug, clubSlug }) {
    return registrationService.createRegistration({
      studentName,
      studentEmail,
      studentPhone,
      college,
      amount: 0,
      eventSlug,
      clubSlug,
    });
  }

  async function seedClubAndEvent(slug = "sec-club", fee = 0) {
    const club = await Club.create({
      name: `Club ${slug}`,
      slug,
      email: `${slug}@zephyr.local`,
      passwordHash: "hash123456",
      status: "approved",
    });
    const event = await Event.create({
      name: `Event ${slug}`,
      slug: `ev-${slug}`,
      club: club._id,
      status: "open",
      fee,
      capacity: 50,
      date: new Date(Date.now() + 86400_000),
    });
    return { club, event };
  }

  await t.test(
    "1. Header-authenticated status, auto-approved QR pass, payment status, and cancellation work cleanly",
    async () => {
      const { club, event } = await seedClubAndEvent("alpha", 0);

      const created = await createSampleRegistration({
        studentName: "Alice Token",
        studentEmail: "alice.token@example.com",
        studentPhone: "9876543210",
        college: "MIT",
        eventSlug: event.slug,
        clubSlug: club.slug,
      });

      assert.ok(created.id);
      assert.ok(created.accessToken);
      const regId = String(created.id);

      // Header-authenticated status lookup works & never leaks token hashes
      const statusRes = await fetch(`${baseUrl}/registrations/${regId}`, {
        headers: { "x-registration-token": created.accessToken },
      });
      assert.equal(statusRes.status, 200);
      const statusBody = await statusRes.json();
      assert.equal(statusBody.studentName, "Alice Token");
      assert.equal("accessTokenHash" in statusBody, false);
      assert.equal("accessTokenRevokedAt" in statusBody, false);

      // Payment status header authentication works cleanly
      const payStatusRes = await fetch(`${baseUrl}/registrations/${regId}/payment/status`, {
        headers: { "x-registration-token": created.accessToken },
      });
      assert.equal(payStatusRes.status, 200);

      const resubmitRes = await fetch(`${baseUrl}/registrations/${regId}/resubmit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-registration-token": created.accessToken,
        },
        body: JSON.stringify({ college: "MIT Pune" }),
      });
      assert.equal(resubmitRes.status, 404);

      // Auto-approved free registrations expose entry passes only to the token holder.
      const unauthPassRes = await fetch(`${baseUrl}/registrations/${regId}/entry-pass`);
      assert.equal(unauthPassRes.status, 404);
      const passRes = await fetch(`${baseUrl}/registrations/${regId}/entry-pass`, {
        headers: { "x-registration-token": created.accessToken },
      });
      assert.equal(passRes.status, 200);
      const passBody = await passRes.json();
      assert.equal(passBody.ok, true);
      assert.ok(passBody.qrCodeDataUrl.startsWith("data:image/png;base64,"));

      // Cancel registration via header works
      const cancelRes = await fetch(`${baseUrl}/registrations/${regId}/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-registration-token": created.accessToken,
        },
        body: JSON.stringify({ reason: "Plans changed" }),
      });
      assert.equal(cancelRes.status, 200);
    },
  );

  await t.test(
    "2. Session exchange issues HttpOnly cookie and one-time stream token works once",
    async () => {
      const { club, event } = await seedClubAndEvent("beta", 0);
      const created = await createSampleRegistration({
        studentName: "Bob Session",
        studentEmail: "bob.session@example.com",
        studentPhone: "9876543211",
        college: "COEP",
        eventSlug: event.slug,
        clubSlug: club.slug,
      });
      const regId = String(created.id);

      const exRes = await fetch(`${baseUrl}/registrations/${regId}/session`, {
        method: "POST",
        headers: { "x-registration-token": created.accessToken },
      });
      assert.equal(exRes.status, 200);
      const exBody = await exRes.json();
      assert.equal(exBody.ok, true);
      assert.ok(exBody.sessionToken);
      assert.ok(exBody.streamToken);
      assert.equal("accessToken" in exBody, false);

      const setCookie = exRes.headers.get("set-cookie") || "";
      assert.ok(setCookie.includes(`${PARTICIPANT_SESSION_COOKIE}=`));
      assert.ok(setCookie.toLowerCase().includes("httponly"));
      assert.ok(setCookie.toLowerCase().includes("samesite=lax"));

      const cookiePair = setCookie.split(";")[0];

      // Cookie-authenticated status works with ZERO headers or query strings
      const cookieStatusRes = await fetch(`${baseUrl}/registrations/${regId}`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(cookieStatusRes.status, 200);

      // Dedicated stream-token endpoint using HttpOnly cookie returns single-use streamToken
      const stRes = await fetch(`${baseUrl}/registrations/${regId}/stream-token`, {
        method: "POST",
        headers: { Cookie: cookiePair },
      });
      assert.equal(stRes.status, 200);
      const stBody = await stRes.json();
      assert.ok(stBody.streamToken);

      // First SSE stream connect with streamToken succeeds
      const controller = new AbortController();
      const firstStream = await fetch(
        `${baseUrl}/registrations/${regId}/stream?streamToken=${encodeURIComponent(stBody.streamToken)}`,
        { signal: controller.signal },
      );
      assert.equal(firstStream.status, 200);
      assert.ok(firstStream.headers.get("content-type")?.includes("text/event-stream"));
      controller.abort();

      // Replaying same one-time streamToken MUST be rejected (404)
      const replayStream = await fetch(
        `${baseUrl}/registrations/${regId}/stream?streamToken=${encodeURIComponent(stBody.streamToken)}`,
      );
      assert.equal(replayStream.status, 404);
    },
  );

  await t.test(
    "3. Invalid, expired, rotated, and revoked tokens & sessions are rejected; history stays scrubbed",
    async () => {
      const { club, event } = await seedClubAndEvent("gamma", 0);
      const otherClub = await Club.create({
        name: "Other Club",
        slug: "other-club-sec",
        email: "other@zephyr.local",
        passwordHash: "hash123",
        status: "approved",
      });

      const created = await createSampleRegistration({
        studentName: "Carol Lifecycle",
        studentEmail: "carol.life@example.com",
        studentPhone: "9876543212",
        college: "VJTI",
        eventSlug: event.slug,
        clubSlug: club.slug,
      });
      const regId = String(created.id);

      // Exchange initial session
      const exRes = await fetch(`${baseUrl}/registrations/${regId}/session`, {
        method: "POST",
        headers: { "x-registration-token": created.accessToken },
      });
      const { sessionToken } = await exRes.json();

      // Invalid & tampered & expired session tokens rejected
      const badTokenRes = await fetch(`${baseUrl}/registrations/${regId}`, {
        headers: { "x-registration-token": "wrong_token_value_12345678901234567890123" },
      });
      assert.equal(badTokenRes.status, 404);

      const tamperedSessionRes = await fetch(`${baseUrl}/registrations/${regId}`, {
        headers: { "x-participant-session": `${sessionToken}tamper` },
      });
      assert.equal(tamperedSessionRes.status, 404);

      const expired = issueParticipantSessionToken({
        registrationId: regId,
        clubId: String(club._id),
        tokenVersion: 1,
        ttlSeconds: -30,
      });
      const expiredRes = await fetch(`${baseUrl}/registrations/${regId}`, {
        headers: { "x-participant-session": expired.sessionToken },
      });
      assert.equal(expiredRes.status, 404);

      // Rotate token -> old accessToken & old sessionToken both invalidated
      const rotateRes = await fetch(`${baseUrl}/registrations/${regId}/token/rotate`, {
        method: "POST",
        headers: { "x-registration-token": created.accessToken },
      });
      assert.equal(rotateRes.status, 200);
      const rotated = await rotateRes.json();
      assert.ok(rotated.accessToken);
      assert.notEqual(rotated.accessToken, created.accessToken);
      assert.equal(rotated.tokenVersion, 2);

      assert.equal(
        (await fetch(`${baseUrl}/registrations/${regId}`, {
          headers: { "x-registration-token": created.accessToken },
        })).status,
        404,
      );
      assert.equal(
        (await fetch(`${baseUrl}/registrations/${regId}`, {
          headers: { "x-participant-session": sessionToken },
        })).status,
        404,
      );

      // New accessToken & new sessionToken succeed
      const freshGet = await fetch(`${baseUrl}/registrations/${regId}`, {
        headers: { "x-registration-token": rotated.accessToken },
      });
      assert.equal(freshGet.status, 200);
      const freshBody = await freshGet.json();
      const historySerialized = JSON.stringify(freshBody.history || []);
      assert.equal(historySerialized.includes(created.accessToken), false);
      assert.equal(historySerialized.includes(rotated.accessToken), false);
      assert.ok(freshBody.history.some((h) => h.action === "access_token_rotated"));

      // Cross-club admin cannot revoke Club Gamma's token
      const clubBToken = createSessionToken({
        role: "club",
        clubId: String(otherClub._id),
        clubSlug: otherClub.slug,
      });
      const crossAdminRevoke = await fetch(`${baseUrl}/registrations/${regId}/token/revoke`, {
        method: "POST",
        headers: { Authorization: `Bearer ${clubBToken}` },
      });
      assert.equal(crossAdminRevoke.status, 403);

      // Revoke via owning club admin -> all tokens & sessions rejected, lookup returns empty
      const clubAToken = createSessionToken({
        role: "club",
        clubId: String(club._id),
        clubSlug: club.slug,
      });
      const adminRevoke = await fetch(`${baseUrl}/registrations/${regId}/token/revoke`, {
        method: "POST",
        headers: { Authorization: `Bearer ${clubAToken}` },
      });
      assert.equal(adminRevoke.status, 200);

      assert.equal(
        (await fetch(`${baseUrl}/registrations/${regId}`, {
          headers: { "x-registration-token": rotated.accessToken },
        })).status,
        404,
      );
      assert.equal(
        (await fetch(`${baseUrl}/registrations/${regId}`, {
          headers: { "x-participant-session": rotated.sessionToken },
        })).status,
        404,
      );

      const lookupAfterRevoke = await fetch(`${baseUrl}/registrations/lookup`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-registration-token": rotated.accessToken,
        },
        body: JSON.stringify({ studentEmail: "carol.life@example.com" }),
      });
      const lookupBody = await lookupAfterRevoke.json();
      assert.equal(lookupBody.registrations.length, 0);
    },
  );

  await t.test(
    "4. Cross-registration replay protection & indistinguishable 404 responses",
    async () => {
      const { club: clubA, event: eventA } = await seedClubAndEvent("replay-a", 0);
      const { club: clubB, event: eventB } = await seedClubAndEvent("replay-b", 0);

      const regA = await createSampleRegistration({
        studentName: "User A",
        studentEmail: "usera@example.com",
        studentPhone: "9876543213",
        college: "College A",
        eventSlug: eventA.slug,
        clubSlug: clubA.slug,
      });
      const regB = await createSampleRegistration({
        studentName: "User B",
        studentEmail: "userb@example.com",
        studentPhone: "9876543214",
        college: "College B",
        eventSlug: eventB.slug,
        clubSlug: clubB.slug,
      });

      const sessionA = issueParticipantSessionToken({
        registrationId: String(regA.id),
        clubId: String(clubA._id),
        tokenVersion: 1,
      });
      const streamA = issueStreamToken({
        registrationId: String(regA.id),
        clubId: String(clubA._id),
        tokenVersion: 1,
      });

      // All endpoints on regB reject regA's access token, session token, and stream token with 404
      const checks = [
        fetch(`${baseUrl}/registrations/${regB.id}`, {
          headers: { "x-registration-token": regA.accessToken },
        }),
        fetch(`${baseUrl}/registrations/${regB.id}`, {
          headers: { Cookie: `${PARTICIPANT_SESSION_COOKIE}=${sessionA.sessionToken}` },
        }),
        fetch(`${baseUrl}/registrations/${regB.id}/stream`, {
          headers: { Cookie: `${PARTICIPANT_SESSION_COOKIE}=${sessionA.sessionToken}` },
        }),
        fetch(`${baseUrl}/registrations/${regB.id}/stream?streamToken=${encodeURIComponent(streamA.streamToken)}`),
        fetch(`${baseUrl}/registrations/${regB.id}/entry-pass`, {
          headers: { "x-registration-token": regA.accessToken },
        }),
        fetch(`${baseUrl}/registrations/${regB.id}/payment/status`, {
          headers: { "x-registration-token": regA.accessToken },
        }),
        fetch(`${baseUrl}/registrations/${regB.id}/cancel`, {
          method: "POST",
          headers: { "x-registration-token": regA.accessToken },
        }),
        fetch(`${baseUrl}/registrations/${regB.id}/session`, {
          method: "POST",
          headers: { "x-registration-token": regA.accessToken },
        }),
      ];

      const responses = await Promise.all(checks);
      for (const r of responses) {
        assert.equal(r.status, 404);
      }

      // Nonexistent ObjectId also returns indistinguishable 404
      const missingRes = await fetch(
        `${baseUrl}/registrations/${new mongoose.Types.ObjectId()}`,
        { headers: { "x-registration-token": regA.accessToken } },
      );
      assert.equal(missingRes.status, 404);
    },
  );

  await t.test(
    "5. SSE requires valid authentication & never opens unauthenticated stream",
    async () => {
      const { club, event } = await seedClubAndEvent("sse-sec", 0);
      const created = await createSampleRegistration({
        studentName: "Eve Stream",
        studentEmail: "eve.stream@example.com",
        studentPhone: "9876543215",
        college: "ICT",
        eventSlug: event.slug,
        clubSlug: club.slug,
      });
      const regId = String(created.id);

      const unauthSse = await fetch(`${baseUrl}/registrations/${regId}/stream`);
      assert.equal(unauthSse.status, 404);

      const exRes = await fetch(`${baseUrl}/registrations/${regId}/session`, {
        method: "POST",
        headers: { "x-registration-token": created.accessToken },
      });
      const cookiePair = (exRes.headers.get("set-cookie") || "").split(";")[0];

      const controller = new AbortController();
      const authSse = await fetch(`${baseUrl}/registrations/${regId}/stream`, {
        headers: { Cookie: cookiePair },
        signal: controller.signal,
      });
      assert.equal(authSse.status, 200);
      assert.ok(authSse.headers.get("content-type")?.includes("text/event-stream"));
      const reader = authSse.body.getReader();
      const firstChunk = await reader.read();
      const chunkText = new TextDecoder().decode(firstChunk.value || new Uint8Array());
      assert.ok(chunkText.includes("event: status"));
      assert.equal(chunkText.includes(created.accessToken), false);
      assert.equal(chunkText.includes("accessTokenHash"), false);
      controller.abort();
    },
  );

  await t.test(
    "6. Pre-token records receive no implicit access & query-token cutoff",
    async () => {
      const { club, event } = await seedClubAndEvent("legacy", 0);

      // Legacy record without accessTokenHash must not be readable or
      // actionable without an explicit credential.
      const legacyReg = await Registration.create({
        studentName: "Legacy Student",
        studentEmail: "legacy@example.com",
        event: event._id,
        club: club._id,
        status: "approved",
        regNo: "LEG-001",
      });
      const legacyId = String(legacyReg._id);

      const legacyGet = await fetch(`${baseUrl}/registrations/${legacyId}`);
      assert.equal(legacyGet.status, 404);

      const legacyPass = await fetch(`${baseUrl}/registrations/${legacyId}/entry-pass`);
      assert.equal(legacyPass.status, 404);

      const legacyCancel = await fetch(`${baseUrl}/registrations/${legacyId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(legacyCancel.status, 404);

      const legacyRotate = await fetch(`${baseUrl}/registrations/${legacyId}/token/rotate`, {
        method: "POST",
      });
      assert.equal(legacyRotate.status, 404);

      const legacyRevoke = await fetch(`${baseUrl}/registrations/${legacyId}/token/revoke`, {
        method: "POST",
      });
      assert.equal(legacyRevoke.status, 404);

      const legacyAfter = await Registration.findById(legacyReg._id).lean();
      assert.equal(legacyAfter.status, "approved", "Legacy row must be untouched");

      // Modern registration with legacy ?token= query param marks X-Deprecated-Auth when migration enabled
      const modern = await createSampleRegistration({
        studentName: "Modern Student",
        studentEmail: "modern@example.com",
        studentPhone: "9876543216",
        college: "SPIT",
        eventSlug: event.slug,
        clubSlug: club.slug,
      });

      process.env.ALLOW_LEGACY_QUERY_REGISTRATION_TOKEN = "true";
      const compatRes = await fetch(
        `${baseUrl}/registrations/${modern.id}?token=${encodeURIComponent(modern.accessToken)}`,
      );
      assert.equal(compatRes.status, 200);
      assert.equal(compatRes.headers.get("x-deprecated-auth"), "registration-query-token");

      // After migration cutoff (ALLOW_LEGACY_QUERY_REGISTRATION_TOKEN=false), ?token= query is rejected
      process.env.ALLOW_LEGACY_QUERY_REGISTRATION_TOKEN = "false";
      const strictRes = await fetch(
        `${baseUrl}/registrations/${modern.id}?token=${encodeURIComponent(modern.accessToken)}`,
      );
      assert.equal(strictRes.status, 404);
    },
  );
});
