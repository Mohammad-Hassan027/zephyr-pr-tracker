import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import bcrypt from "bcryptjs";
import { setupTestDb, teardownTestDb } from "./setup-test-db.js";
import { app } from "../server.js";
import Club from "../models/Club.js";
import { createSessionToken } from "../utils/auth.js";

let server;
let baseUrl;
let club;
let token;

describe("club profile routes & validation", () => {
  before(async () => {
    await setupTestDb();
    const passwordHash = await bcrypt.hash("secret-pass-123", 10);
    club = await Club.create({
      name: "CSI Student Chapter",
      slug: "csi-profile-test",
      email: "csi-profile-test@example.test",
      passwordHash,
      status: "approved",
      published: true,
    });
    token = createSessionToken({
      role: "club",
      clubId: club._id,
      clubSlug: club.slug,
      tokenVersion: club.tokenVersion ?? 1,
    });

    server = app.listen(0);
    await once(server, "listening");
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}/api`;
  });

  after(async () => {
    if (server) {
      server.close();
      await once(server, "close");
    }
    await teardownTestDb();
  });

  it("updates and exposes rich club profile fields publicly", async () => {
    const patchRes = await fetch(`${baseUrl}/clubs/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "  Computer Society of India – TCET  ",
        shortName: "CSI",
        category: "Computing & Security",
        logoUrl: "https://res.cloudinary.com/demo/image/upload/csi-logo.png",
        description: "Flagship computing and hackathon chapter.",
        institution: "TCET Mumbai",
        contactName: "Aarav Mehta",
        contactRole: "Chairperson",
        contactEmail: "csi@zephyr-tech.in",
        contactPhone: "+91 98765 43210",
        registrationRules: "Carry valid college ID card.",
        socialLinks: {
          website: "https://csi-tcet.example.org",
          instagram: "https://instagram.com/csi_tcet",
          linkedin: "https://linkedin.com/company/csi-tcet",
        },
        published: true,
      }),
    });

    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.ok, true);
    assert.equal(patchBody.club.name, "Computer Society of India – TCET");
    assert.equal(patchBody.club.shortName, "CSI");
    assert.equal(patchBody.club.category, "Computing & Security");
    assert.equal(patchBody.club.passwordHash, undefined);

    const publicRes = await fetch(`${baseUrl}/clubs/public/${club.slug}`);
    assert.equal(publicRes.status, 200);
    const publicBody = await publicRes.json();
    assert.equal(publicBody.name, "Computer Society of India – TCET");
    assert.equal(publicBody.shortName, "CSI");
    assert.equal(publicBody.category, "Computing & Security");
    assert.equal(publicBody.contactEmail, "csi@zephyr-tech.in");
    assert.equal(publicBody.registrationRules, "Carry valid college ID card.");
    assert.equal(publicBody.passwordHash, undefined);
    assert.equal(publicBody.email, undefined);
  });

  it("rejects empty name, unsafe URLs, and invalid email", async () => {
    const emptyName = await fetch(`${baseUrl}/clubs/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: "   " }),
    });
    assert.equal(emptyName.status, 400);

    const badUrl = await fetch(`${baseUrl}/clubs/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        socialLinks: { website: "javascript:alert(1)" },
      }),
    });
    assert.equal(badUrl.status, 400);

    const badLogo = await fetch(`${baseUrl}/clubs/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ logoUrl: "data:image/svg+xml,<svg/>" }),
    });
    assert.equal(badLogo.status, 400);

    const badEmail = await fetch(`${baseUrl}/clubs/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ contactEmail: "invalid-email" }),
    });
    assert.equal(badEmail.status, 400);
  });

  it("looks up the exact requested slug when multiple approved clubs exist", async () => {
    const passwordHash = await bcrypt.hash("other-pass-123", 10);
    await Club.create([
      {
        name: "Alpha Club",
        slug: "alpha-profile-test",
        email: "alpha-profile-test@example.test",
        passwordHash,
        status: "approved",
        published: true,
      },
      {
        name: "Omega Club",
        slug: "omega-profile-test",
        email: "omega-profile-test@example.test",
        passwordHash,
        status: "approved",
        published: true,
      },
      {
        name: "Presentation Demo Club",
        slug: "presentation-demo-club",
        email: "presentation-demo-club@example.test",
        passwordHash,
        status: "approved",
        published: true,
      },
      {
        name: "Scratch Test Club",
        slug: "t",
        email: "scratch-t@example.test",
        passwordHash,
        status: "approved",
        published: true,
      },
    ]);

    const omegaRes = await fetch(`${baseUrl}/clubs/public/omega-profile-test`);
    assert.equal(omegaRes.status, 200);
    const omegaBody = await omegaRes.json();
    assert.equal(omegaBody.slug, "omega-profile-test");

    const alphaRes = await fetch(`${baseUrl}/clubs/public/alpha-profile-test`);
    assert.equal(alphaRes.status, 200);
    const alphaBody = await alphaRes.json();
    assert.equal(alphaBody.slug, "alpha-profile-test");

    const missingRes = await fetch(`${baseUrl}/clubs/public/does-not-exist`);
    assert.equal(missingRes.status, 404);

    const presentationRes = await fetch(`${baseUrl}/clubs/public/presentation-demo-club`);
    assert.equal(presentationRes.status, 404);

    const scratchRes = await fetch(`${baseUrl}/clubs/public/t`);
    assert.equal(scratchRes.status, 404);
  });

  it("hides club from public profile endpoint when unpublished", async () => {
    const hideRes = await fetch(`${baseUrl}/clubs/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ published: false }),
    });
    assert.equal(hideRes.status, 200);

    const publicRes = await fetch(`${baseUrl}/clubs/public/${club.slug}`);
    assert.equal(publicRes.status, 404);
  });

  it("signs club-logo uploads when Cloudinary credentials are set", async () => {
    const prevName = process.env.CLOUDINARY_CLOUD_NAME;
    const prevKey = process.env.CLOUDINARY_API_KEY;
    const prevSecret = process.env.CLOUDINARY_API_SECRET;
    process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
    process.env.CLOUDINARY_API_KEY = "123456";
    process.env.CLOUDINARY_API_SECRET = "test-secret";

    try {
      const signRes = await fetch(`${baseUrl}/media/sign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ assetType: "club-logo" }),
      });
      assert.equal(signRes.status, 200);
      const body = await signRes.json();
      assert.equal(body.folder, "zephyr/clubs/logos");
      assert.equal(body.cloudName, "demo-cloud");
      assert.ok(body.signature);
    } finally {
      if (prevName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
      else process.env.CLOUDINARY_CLOUD_NAME = prevName;
      if (prevKey === undefined) delete process.env.CLOUDINARY_API_KEY;
      else process.env.CLOUDINARY_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
      else process.env.CLOUDINARY_API_SECRET = prevSecret;
    }
  });
});
