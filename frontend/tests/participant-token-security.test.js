/**
 * frontend/tests/participant-token-security.test.js
 *
 * Verifies Phase 5 participant access-token transport hardening:
 * 1. API helpers never append long-lived tokens to URL query strings.
 * 2. SSE hooks exchange tokens via POST /session before opening EventSource without query params.
 * 3. Next.js BFF routes enforce HttpOnly session cookies / headers without proxying raw tokens in query strings.
 * 4. Downloaded confirmation receipts do not embed raw long-lived access tokens.
 * 5. Client token URL resolution scrubs #token= and ?token= via history.replaceState.
 *
 * Run: node tests/participant-token-security.test.js
 */

"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
let failed = 0;

function check(condition, label) {
  if (condition) {
    console.log(`  ✔ ${label}`);
    passed++;
  } else {
    console.error(`  ✘ ${label}`);
    failed++;
  }
}

function readFrontendFile(relPath) {
  return fs.readFileSync(path.resolve(__dirname, "..", relPath), "utf8");
}

console.log("\n=== RUNNING PARTICIPANT ACCESS-TOKEN SECURITY TESTS ===");

// 1. Frontend API helpers never pass tokens in query parameters
{
  console.log("\n[Test 1] Frontend API helpers omit query-string tokens");
  const regApiSrc = readFrontendFile("lib/api/registrations.ts");
  const payApiSrc = readFrontendFile("lib/api/payments.ts");
  const checkInApiSrc = readFrontendFile("lib/api/check-in.ts");

  check(
    !regApiSrc.includes("params: token") &&
      !regApiSrc.includes("?token=") &&
      regApiSrc.includes('headers["x-registration-token"]') &&
      regApiSrc.includes("exchangeRegistrationSession"),
    "registrations.ts sends tokens via x-registration-token header / session exchange, never query params",
  );
  check(
    !payApiSrc.includes("params: token") &&
      !payApiSrc.includes("?token=") &&
      payApiSrc.includes('headers["x-registration-token"]'),
    "payments.ts sends tokens via x-registration-token header, never query params",
  );
  check(
    !checkInApiSrc.includes("?token=") &&
      checkInApiSrc.includes('headers["x-registration-token"]'),
    "check-in.ts uses standardized x-registration-token header without query params",
  );
}

// 2. SSE hook and Next.js stream/session/entry-pass BFF routes
{
  console.log("\n[Test 2] SSE session exchange & Next.js BFF cookie transport");
  const sseHookSrc = readFrontendFile("features/registrations/useRegistrationStatus.ts");
  const streamRouteSrc = readFrontendFile("app/api/registrations/[id]/stream/route.ts");
  const sessionRouteSrc = readFrontendFile("app/api/registrations/[id]/session/route.ts");
  const entryPassRouteSrc = readFrontendFile("app/api/registrations/[id]/entry-pass/route.ts");

  check(
    sseHookSrc.includes("exchangeRegistrationSession") &&
      !sseHookSrc.includes("?token=") &&
      sseHookSrc.includes("withCredentials: true"),
    "useRegistrationStatus exchanges token before EventSource and never appends ?token=",
  );
  check(
    !streamRouteSrc.includes('searchParams.get("token")') &&
      streamRouteSrc.includes("zephyr_participant_session") &&
      streamRouteSrc.includes("x-participant-session"),
    "SSE proxy reads HttpOnly cookie/headers and does not accept raw ?token= query param",
  );
  check(
    sessionRouteSrc.includes("httpOnly: true") &&
      sessionRouteSrc.includes('sameSite: "lax"') &&
      sessionRouteSrc.includes('process.env.NODE_ENV === "production"') &&
      !sessionRouteSrc.includes("accessToken: data.accessToken"),
    "Session exchange BFF sets Secure/HttpOnly/SameSite=Lax cookie without echoing sessionToken",
  );
  check(
    !entryPassRouteSrc.includes("undefined") &&
      entryPassRouteSrc.includes("x-registration-token") &&
      entryPassRouteSrc.includes("x-participant-session"),
    "Entry pass BFF forwards participant headers/cookie without broken proxyBackendRequest",
  );
}

// 3. Rendered HTML receipts exclude raw access tokens
{
  console.log("\n[Test 3] Downloaded receipt excludes raw access token");
  const statusCardSrc = readFrontendFile("features/registrations/RegistrationStatusCard.tsx");
  const receiptCallMatch = statusCardSrc.match(
    /buildConfirmationReceiptHtml\([\s\S]*?\)\s*;/,
  );
  check(
    Boolean(receiptCallMatch) &&
      !receiptCallMatch[0].includes("accessToken: resolvedToken"),
    "RegistrationStatusCard.handleDownloadReceipt does not embed raw accessToken in downloaded HTML",
  );
  check(
    statusCardSrc.includes("rotateRegistrationAccessToken"),
    "RegistrationStatusCard exposes token rotation control",
  );
}

// 4. URL scrubbing helper behavior
{
  console.log("\n[Test 4] Token resolution scrubs #token and ?token from browser URL");
  const tokenHelperSrc = readFrontendFile("lib/registration-token.ts");
  check(
    tokenHelperSrc.includes("scrubRegistrationTokenFromUrl") &&
      tokenHelperSrc.includes("window.history.replaceState") &&
      tokenHelperSrc.includes("clearRegistrationToken"),
    "registration-token.ts saves extracted tokens and scrubs URL fragments/queries",
  );
}

console.log(`\n${"=".repeat(56)}`);
if (failed === 0) {
  console.log(`✅ ALL ${passed} PARTICIPANT TOKEN SECURITY TESTS PASSED`);
} else {
  console.error(`❌ ${failed} TESTS FAILED, ${passed} passed`);
  process.exit(1);
}
