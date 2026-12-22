import "dotenv/config";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import PRMember from "../models/PRMember.js";
import Registration from "../models/Registration.js";
import { createSessionToken } from "../utils/auth.js";
import registrationRoutes from "../routes/registrations.js";
import errorHandler from "../middleware/errorHandler.js";
import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import backendApp from "../server.js";

async function runRouteSmokeTests() {
  console.log("=== RUNNING REGISTRATION ROUTES SMOKE TESTS ===");

  await setupTestDb();

  const authClub = await Club.create({
    name: "Registration Smoke Club",
    slug: "registration-smoke-club",
    email: "registration-smoke@example.com",
    passwordHash: "hash",
    status: "approved",
  });

  const validToken = createSessionToken({
    role: "club",
    clubId: authClub._id.toString(),
    clubSlug: authClub.slug,
  });

  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${validToken}`,
    Connection: "close",
  };

  const app = express();
  app.use(express.json());
  app.use("/api/registrations", registrationRoutes);
  app.use(errorHandler);

  const server = http.createServer(app);
  const fullServer = http.createServer(backendApp);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  await new Promise((resolve) => fullServer.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/registrations`;
  const fullApiUrl = `http://127.0.0.1:${fullServer.address().port}/api`;

  try {
    // 1. Removed upload-signature route
    console.log("\n[Smoke Test 1] GET removed /upload-signature route");
    const sigRes = await fetch(`${baseUrl}/upload-signature`, {
      headers: { Connection: "close" },
    });
    const sigBody = await sigRes.json();
    assert.notEqual(sigRes.status, 200);
    assert.equal(sigBody.signature, undefined);
    console.log("✔ Upload signature route is absent");

    const uploadsRes = await fetch(`${fullApiUrl}/uploads/sign`, {
      headers: { Connection: "close" },
    });
    assert.equal(uploadsRes.status, 404);
    console.log("✔ Removed /api/uploads/sign endpoint returns 404");

    // 2. POST /check-duplicate (validation error)
    console.log("\n[Smoke Test 2] POST /check-duplicate (validation error)");
    const dupRes = await fetch(`${baseUrl}/check-duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Connection: "close" },
      body: JSON.stringify({}),
    });
    assert.equal(dupRes.status, 400);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.error, "clubSlug, eventSlug, and studentEmail are required");
    console.log("✔ Check duplicate validation check passed!");

    // 3. POST /lookup (validation error)
    console.log("\n[Smoke Test 3] POST /lookup (validation error)");
    const lookupRes = await fetch(`${baseUrl}/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Connection: "close" },
      body: JSON.stringify({}),
    });
    assert.equal(lookupRes.status, 400);
    const lookupBody = await lookupRes.json();
    assert.equal(lookupBody.error, "Student email is required");
    console.log("✔ Lookup validation check passed!");

    // 3b. POST /lookup with an unknown club slug is a 404, not a silent global search
    console.log("\n[Smoke Test 3b] POST /lookup (unknown club)");
    const unknownClubLookup = await fetch(`${baseUrl}/lookup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-registration-token": "some-token",
        Connection: "close",
      },
      body: JSON.stringify({
        studentEmail: "someone@example.com",
        clubSlug: "does-not-exist",
      }),
    });
    assert.equal(unknownClubLookup.status, 404);
    console.log("✔ Unknown club lookup returns 404!");

    // 4. POST / (missing club identifier)
    console.log("\n[Smoke Test 4] POST / (missing club identifier)");
    const createRes = await fetch(`${baseUrl}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Connection: "close" },
      body: JSON.stringify({ studentEmail: "test@example.com" }),
    });
    assert.equal(createRes.status, 400);
    const createBody = await createRes.json();
    assert.equal(createBody.code, "VALIDATION_ERROR");
    assert.ok(createBody.details?.studentName);
    console.log("✔ Create registration validation check passed!");

    // 5. POST /bulk-approve (missing ids, authenticated)
    console.log("\n[Smoke Test 5] POST /bulk-approve (missing ids)");
    const bulkAppRes = await fetch(`${baseUrl}/bulk-approve`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(bulkAppRes.status, 400);
    const bulkAppBody = await bulkAppRes.json();
    assert.equal(bulkAppBody.error, "ids must be a non-empty array");
    console.log("✔ Bulk approve validation check passed!");

    // 6. POST /bulk-reject (missing ids, authenticated)
    console.log("\n[Smoke Test 6] POST /bulk-reject (missing ids)");
    const bulkRejRes = await fetch(`${baseUrl}/bulk-reject`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(bulkRejRes.status, 400);
    const bulkRejBody = await bulkRejRes.json();
    assert.equal(bulkRejBody.error, "ids must be a non-empty array");
    console.log("✔ Bulk reject validation check passed!");

    // 7. GET /stats/member (missing referral code for admin)
    console.log("\n[Smoke Test 7] GET /stats/member (missing code)");
    const memberRes = await fetch(`${baseUrl}/stats/member`, {
      headers: authHeaders,
    });
    assert.equal(memberRes.status, 400);
    const memberBody = await memberRes.json();
    assert.equal(memberBody.error, "Referral code required");
    console.log("✔ Member stats validation check passed!");

    // 8. GET /queue/pending (authenticated DB check)
    console.log("\n[Smoke Test 8] GET /queue/pending");
    const queueRes = await fetch(`${baseUrl}/queue/pending`, {
      headers: authHeaders,
    });
    assert.equal(queueRes.status, 200);
    console.log(`✔ Pending queue route responded (status ${queueRes.status})`);

    // 9. GET /stats/summary (authenticated DB check)
    console.log("\n[Smoke Test 9] GET /stats/summary");
    const summaryRes = await fetch(`${baseUrl}/stats/summary`, {
      headers: authHeaders,
    });
    assert.equal(summaryRes.status, 200);
    console.log(`✔ Stats summary route responded (status ${summaryRes.status})`);

    // 10. GET /audit (authenticated DB check)
    console.log("\n[Smoke Test 10] GET /audit");
    const auditRes = await fetch(`${baseUrl}/audit`, {
      headers: authHeaders,
    });
    assert.equal(auditRes.status, 200);
    console.log(`✔ Audit log route responded (status ${auditRes.status})`);

    // 11. GET /stats/member revenue aggregation with string clubId in JWT
    console.log("\n[Smoke Test 11] GET /stats/member (revenue aggregation for approved referrals)");
    const club = await Club.create({
      name: "Revenue Test Club",
      slug: `rev-club-${Date.now()}`,
      email: `rev-${Date.now()}@test.com`,
      passwordHash: "hash",
      status: "approved",
    });
    const ev = await Event.create({
      name: "Paid Coding Event",
      slug: `paid-ev-${Date.now()}`,
      fee: 100,
      club: club._id,
      status: "open",
    });
    await PRMember.create({
      name: "Revenue Test PR",
      code: "PRREV1",
      passwordHash: "hash",
      club: club._id,
    });
    await Registration.insertMany([
      {
        studentName: "Alice",
        studentEmail: "alice@test.com",
        amount: 100,
        event: ev._id,
        club: club._id,
        referralCode: "PRREV1",
        status: "approved",
        regNo: `REG-REV-${Date.now()}-1`,
      },
      {
        studentName: "Bob",
        studentEmail: "bob@test.com",
        amount: 100,
        event: ev._id,
        club: club._id,
        referralCode: "PRREV1",
        status: "approved",
        regNo: `REG-REV-${Date.now()}-2`,
      },
      {
        studentName: "Charlie",
        studentEmail: "charlie@test.com",
        amount: 100,
        event: ev._id,
        club: club._id,
        referralCode: "PRREV1",
        status: "approved",
        regNo: `REG-REV-${Date.now()}-3`,
      },
      {
        studentName: "Pending User",
        studentEmail: "pending@test.com",
        amount: 100,
        event: ev._id,
        club: club._id,
        referralCode: "PRREV1",
        status: "pending",
      },
    ]);

    const prToken = createSessionToken({
      role: "pr",
      code: "PRREV1",
      clubId: String(club._id),
      clubSlug: club.slug,
    });
    const prStatsRes = await fetch(`${baseUrl}/stats/member`, {
      headers: {
        Authorization: `Bearer ${prToken}`,
        Connection: "close",
      },
    });
    assert.equal(prStatsRes.status, 200);
    const prStatsBody = await prStatsRes.json();
    assert.equal(prStatsBody.totalApproved, 3);
    assert.equal(prStatsBody.totalPending, 1);
    assert.equal(prStatsBody.totalRevenue, 300);
    console.log("✔ Member stats returned totalApproved=3 and totalRevenue=300!");

    await Registration.deleteMany({ club: club._id });
    await PRMember.deleteMany({ club: club._id });
    await Event.deleteMany({ club: club._id });
    await Club.deleteMany({ _id: club._id });

    console.log("\n=== ALL REGISTRATION ROUTES SMOKE TESTS PASSED ===");
  } finally {
    if (typeof server.closeAllConnections === "function") {
      server.closeAllConnections();
    }
    if (typeof fullServer.closeAllConnections === "function") {
      fullServer.closeAllConnections();
    }
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => fullServer.close(resolve));
    await teardownTestDb();
  }
}

runRouteSmokeTests().catch((err) => {
  console.error("Route Smoke Test Failed:", err);
  process.exit(1);
});
