import crypto from "node:crypto";
import { getAuthSecret } from "../auth/token.service.js";

const TOKEN_BYTES = 32;
const TOKEN_VERSION = 1;
const DEFAULT_PARTICIPANT_SESSION_TTL_SECONDS = 60 * 60 * 2; // 2 hours
const DEFAULT_STREAM_TOKEN_TTL_SECONDS = 60; // 60 seconds
const MAX_CONSUMED_STREAM_JTIS = 5000;

export const PARTICIPANT_SESSION_COOKIE = "zephyr_participant_session";
export const ACCESS_TOKEN_SELECT =
  "+accessTokenHash +accessTokenVersion +accessTokenRevokedAt";

// Bounded in-memory single-use JTI store for one-time SSE stream tokens.
const consumedStreamJtis = new Map();

function pruneConsumedStreamJtis(nowSec = Math.floor(Date.now() / 1000)) {
  for (const [jti, exp] of consumedStreamJtis.entries()) {
    if (exp < nowSec) {
      consumedStreamJtis.delete(jti);
    }
  }
  while (consumedStreamJtis.size > MAX_CONSUMED_STREAM_JTIS) {
    const oldestKey = consumedStreamJtis.keys().next().value;
    if (!oldestKey) break;
    consumedStreamJtis.delete(oldestKey);
  }
}

export function clearConsumedStreamTokens() {
  consumedStreamJtis.clear();
}

export function getParticipantSessionTtlSeconds() {
  const raw = Number(process.env.PARTICIPANT_SESSION_TTL_SECONDS);
  if (Number.isFinite(raw) && raw >= 60 && raw <= 86400) {
    return Math.floor(raw);
  }
  return DEFAULT_PARTICIPANT_SESSION_TTL_SECONDS;
}

export function getStreamTokenTtlSeconds() {
  const raw = Number(process.env.STREAM_TOKEN_TTL_SECONDS);
  if (Number.isFinite(raw) && raw >= 15 && raw <= 600) {
    return Math.floor(raw);
  }
  return DEFAULT_STREAM_TOKEN_TTL_SECONDS;
}

export function isLegacyQueryTokenAllowed() {
  return process.env.ALLOW_LEGACY_QUERY_REGISTRATION_TOKEN !== "false";
}

export function issueRegistrationAccessToken() {
  const rawToken = crypto.randomBytes(TOKEN_BYTES).toString("base64url");
  return { rawToken, tokenHash: hashRegistrationAccessToken(rawToken) };
}

export function hashRegistrationAccessToken(token) {
  return crypto
    .createHash("sha256")
    .update(String(token || ""))
    .digest("hex");
}

export function isValidRegistrationAccessToken(token, expectedHash) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return false;
  }
  const actual = Buffer.from(hashRegistrationAccessToken(token), "hex");
  const expected = Buffer.from(String(expectedHash || ""), "hex");
  return (
    actual.length > 0 &&
    actual.length === expected.length &&
    crypto.timingSafeEqual(actual, expected)
  );
}

function timingSafeEqualString(a, b) {
  const aBuf = Buffer.from(String(a || ""));
  const bBuf = Buffer.from(String(b || ""));
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function signScopedToken(domainPrefix, claims) {
  const bodyB64 = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`${domainPrefix}:${bodyB64}`)
    .digest("base64url");
  return `${bodyB64}.${sig}`;
}

function verifyScopedToken(domainPrefix, expectedType, token) {
  if (typeof token !== "string" || !token.includes(".")) {
    return { valid: false, error: "Malformed participant session token" };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, error: "Malformed participant session token" };
  }

  const [bodyB64, signature] = parts;
  let expectedSig;
  try {
    expectedSig = crypto
      .createHmac("sha256", getAuthSecret())
      .update(`${domainPrefix}:${bodyB64}`)
      .digest("base64url");
  } catch (err) {
    return { valid: false, error: err?.message || "Secret unavailable" };
  }

  if (!timingSafeEqualString(signature, expectedSig)) {
    return { valid: false, error: "Invalid participant session signature" };
  }

  let claims;
  try {
    claims = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8"));
  } catch {
    return { valid: false, error: "Malformed participant session payload" };
  }

  if (claims?.v !== TOKEN_VERSION || claims?.typ !== expectedType || !claims?.rid) {
    return { valid: false, error: "Invalid participant session claims" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!claims.exp || Number(claims.exp) < nowSec) {
    return { valid: false, error: "Participant session expired" };
  }

  return { valid: true, claims };
}

/**
 * Issues a short-lived signed participant status session token scoped to
 * registration ID, club ID, and accessTokenVersion.
 */
export function issueParticipantSessionToken({
  registrationId,
  clubId = "",
  tokenVersion = 1,
  ttlSeconds = getParticipantSessionTtlSeconds(),
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const parsedTtl = Number(ttlSeconds);
  const effectiveTtl = Number.isFinite(parsedTtl)
    ? parsedTtl
    : DEFAULT_PARTICIPANT_SESSION_TTL_SECONDS;
  const claims = {
    v: TOKEN_VERSION,
    typ: "ps",
    rid: String(registrationId),
    cid: clubId ? String(clubId) : "",
    ver: Number(tokenVersion || 1),
    iat: nowSec,
    exp: nowSec + effectiveTtl,
  };
  return {
    sessionToken: signScopedToken("ps", claims),
    expiresAt: new Date(claims.exp * 1000).toISOString(),
    expiresInSeconds: effectiveTtl,
    tokenVersion: claims.ver,
  };
}

export function verifyParticipantSessionToken(token) {
  return verifyScopedToken("ps", "ps", token);
}

/**
 * Issues a short-lived single-use SSE stream token bound to registrationId, clubId, and tokenVersion.
 */
export function issueStreamToken({
  registrationId,
  clubId = "",
  tokenVersion = 1,
  ttlSeconds = getStreamTokenTtlSeconds(),
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const parsedTtl = Number(ttlSeconds);
  const effectiveTtl = Number.isFinite(parsedTtl)
    ? parsedTtl
    : DEFAULT_STREAM_TOKEN_TTL_SECONDS;
  const claims = {
    v: TOKEN_VERSION,
    typ: "sse",
    jti: crypto.randomBytes(16).toString("hex"),
    rid: String(registrationId),
    cid: clubId ? String(clubId) : "",
    ver: Number(tokenVersion || 1),
    iat: nowSec,
    exp: nowSec + effectiveTtl,
  };
  return {
    streamToken: signScopedToken("sse", claims),
    expiresAt: new Date(claims.exp * 1000).toISOString(),
    expiresInSeconds: effectiveTtl,
    tokenVersion: claims.ver,
  };
}

/**
 * Verifies and marks a one-time stream token as consumed so replay fails immediately.
 */
export function consumeStreamToken(token) {
  const verified = verifyScopedToken("sse", "sse", token);
  if (!verified.valid) return verified;

  const { claims } = verified;
  if (!claims.jti || typeof claims.jti !== "string") {
    return { valid: false, error: "Stream token missing nonce" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  pruneConsumedStreamJtis(nowSec);

  if (consumedStreamJtis.has(claims.jti)) {
    return { valid: false, error: "Stream token already used" };
  }

  consumedStreamJtis.set(claims.jti, Number(claims.exp));
  return { valid: true, claims };
}

export function parseCookieHeader(cookieHeader, cookieName) {
  if (!cookieHeader || typeof cookieHeader !== "string" || !cookieName) {
    return null;
  }
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key !== cookieName) continue;
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return null;
}

export function getParticipantSessionCookieOptions(
  maxAgeSeconds = getParticipantSessionTtlSeconds(),
) {
  const isProduction = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: Math.max(0, Number(maxAgeSeconds) || 0) * 1000,
    path: "/",
  };
}

/**
 * Extracts participant credentials from request headers, HttpOnly cookie, optional body,
 * and (when migration flag enabled) legacy query string.
 */
export function extractRegistrationCredential(
  req,
  { allowQueryToken = isLegacyQueryTokenAllowed(), allowStreamToken = false, allowBodyToken = false } = {},
) {
  const headerToken =
    (typeof req.get === "function"
      ? req.get("x-registration-token") || req.get("x-registration-access-token")
      : req.headers?.["x-registration-token"] || req.headers?.["x-registration-access-token"]) ||
    null;

  const bodyToken =
    allowBodyToken && typeof req.body?.accessToken === "string"
      ? req.body.accessToken.trim() || null
      : null;

  const queryToken =
    allowQueryToken && typeof req.query?.token === "string" && req.query.token.trim()
      ? req.query.token.trim()
      : null;

  const accessToken = headerToken || bodyToken || queryToken || null;
  const usedLegacyQueryToken = Boolean(!headerToken && !bodyToken && queryToken);

  const headerSession =
    (typeof req.get === "function"
      ? req.get("x-participant-session")
      : req.headers?.["x-participant-session"]) || null;
  const cookieSession = parseCookieHeader(
    req.headers?.cookie,
    PARTICIPANT_SESSION_COOKIE,
  );
  const sessionToken = headerSession || cookieSession || null;

  const streamToken = allowStreamToken
    ? ((typeof req.get === "function"
        ? req.get("x-stream-token")
        : req.headers?.["x-stream-token"]) ||
        (typeof req.query?.streamToken === "string" && req.query.streamToken.trim()
          ? req.query.streamToken.trim()
          : null))
    : null;

  return {
    accessToken,
    sessionToken,
    streamToken,
    usedLegacyQueryToken,
  };
}

function normalizeCredentialInput(credentialOrToken) {
  if (!credentialOrToken) {
    return { accessToken: null, sessionToken: null, streamToken: null };
  }
  if (typeof credentialOrToken === "string") {
    // Support passing either a raw 43-char access token or a signed scoped session token string
    if (credentialOrToken.includes(".")) {
      return { accessToken: null, sessionToken: credentialOrToken, streamToken: null };
    }
    return { accessToken: credentialOrToken, sessionToken: null, streamToken: null };
  }
  return {
    accessToken: credentialOrToken.accessToken || null,
    sessionToken: credentialOrToken.sessionToken || null,
    streamToken: credentialOrToken.streamToken || null,
  };
}

function claimsMatchRegistration(claims, registration) {
  const regId = String(registration._id || registration.id || "");
  if (!regId || String(claims.rid) !== regId) {
    return false;
  }
  const regClubId = String(
    registration.club?._id || registration.club?.id || registration.club || "",
  );
  if (claims.cid && regClubId && String(claims.cid) !== regClubId) {
    return false;
  }
  const currentVersion = Number(registration.accessTokenVersion || 1);
  if (Number(claims.ver || 1) !== currentVersion) {
    return false;
  }
  if (registration.accessTokenRevokedAt) {
    return false;
  }
  return true;
}

/**
 * Validates access to a registration using:
 * 1) One-time stream token (for SSE when provided)
 * 2) Short-lived signed participant session cookie/header
 * 3) Long-lived access token (header / legacy migration fallback)
 * 4) Legacy no-hash migration fallback ONLY if unrevoked and no invalid credential was supplied
 */
export function verifyRegistrationAccess(
  registration,
  credentialOrToken,
  { allowLegacyNoHashFallback = true, requireExplicitCredential = false } = {},
) {
  if (!registration) {
    return { ok: false, reason: "not_found" };
  }

  if (registration.accessTokenRevokedAt) {
    // Even if a streamToken was presented, still consume it so revoked replays can't probe
    const { streamToken } = normalizeCredentialInput(credentialOrToken);
    if (streamToken) consumeStreamToken(streamToken);
    return { ok: false, reason: "revoked" };
  }

  const { accessToken, sessionToken, streamToken } =
    normalizeCredentialInput(credentialOrToken);

  if (streamToken) {
    const consumed = consumeStreamToken(streamToken);
    if (consumed.valid && claimsMatchRegistration(consumed.claims, registration)) {
      return { ok: true, method: "stream_token", claims: consumed.claims };
    }
    // If streamToken was explicitly supplied and invalid, only continue if another valid credential exists
    if (!accessToken && !sessionToken) {
      return { ok: false, reason: consumed.error || "invalid_stream_token" };
    }
  }

  if (sessionToken) {
    const verifiedSession = verifyParticipantSessionToken(sessionToken);
    if (verifiedSession.valid && claimsMatchRegistration(verifiedSession.claims, registration)) {
      return { ok: true, method: "session_token", claims: verifiedSession.claims };
    }
    if (!accessToken) {
      return { ok: false, reason: verifiedSession.error || "invalid_session" };
    }
  }

  if (registration.accessTokenHash) {
    if (accessToken && isValidRegistrationAccessToken(accessToken, registration.accessTokenHash)) {
      return { ok: true, method: "access_token" };
    }
    return { ok: false, reason: "invalid_access_token" };
  }

  // Legacy pre-token registration (no accessTokenHash stored yet)
  if (!requireExplicitCredential && allowLegacyNoHashFallback && !accessToken && !sessionToken && !streamToken) {
    return { ok: true, method: "legacy_unhashed" };
  }
  if (!requireExplicitCredential && allowLegacyNoHashFallback && accessToken) {
    return { ok: true, method: "legacy_unhashed" };
  }

  return { ok: false, reason: "missing_credentials" };
}
