/**
 * frontend/tests/payment-flow.test.js
 *
 * Tests:
 * 1. Payment pending state ("Payment verification pending", never falsely marked paid)
 * 2. Payment success state
 * 3. Payment failure, cancellation, and timeout states
 * 4. Retry behavior preserving registrationId/accessToken
 * 5. Safe display of provider errors (redacting secrets/keys)
 * 6. Static security check: no secret env keys or secrets rendered to client code
 * 7. Confirmation flow view-model handling of gateway paymentState (pending, paid, failed, refunded, disputed)
 *
 * Run: node tests/payment-flow.test.js
 */

"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const {
  sanitizeClientPaymentError,
  getCheckoutMode,
  createInitialPaymentUiState,
  reducePaymentUiState,
  getPaymentStateDisplay,
} = require("../lib/payment-flow.js");

const { getConfirmationFlowViewModel } = require("../lib/confirmation-flow.js");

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

console.log("\n=== RUNNING FRONTEND PAYMENT FLOW TESTS ===");

// 1. Payment pending state
{
  console.log("\n[Test 1] Payment verification pending state");
  let state = createInitialPaymentUiState();
  state = reducePaymentUiState(state, { type: "ORDER_CREATING" });
  check(state.phase === "creating_order", "Transitions to creating_order");

  state = reducePaymentUiState(state, {
    type: "ORDER_CREATED",
    registrationId: "reg_1",
    accessToken: "tok_1",
    paymentId: "pay_1",
    orderId: "order_1",
    amountMinor: 15000,
    currency: "INR",
  });
  check(state.phase === "checkout_open" && state.orderId === "order_1", "Opens checkout with order_1");

  state = reducePaymentUiState(state, { type: "CALLBACK_VERIFYING" });
  check(state.phase === "verifying_callback", "Transitions to verifying_callback");

  state = reducePaymentUiState(state, { type: "WEBHOOK_PENDING" });
  check(state.phase === "pending_webhook", "Transitions to pending_webhook after callback");
  check(
    state.message === "Payment verification pending",
    "Shows 'Payment verification pending' instead of falsely marking paid",
  );

  const vm = getConfirmationFlowViewModel({
    id: "reg_1",
    status: "pending",
    paymentState: "pending",
    paymentId: "pay_1",
    amount: 150,
    studentName: "Alice",
    studentEmail: "alice@test.com",
    createdAt: new Date().toISOString(),
    event: { name: "Hackathon" },
  });
  check(
    vm.paymentStatus.label === "Payment verification pending",
    "Confirmation view-model reports 'Payment verification pending' for gateway pending state",
  );
}

// 2. Payment success state
{
  console.log("\n[Test 2] Payment success state");
  let state = createInitialPaymentUiState();
  state = reducePaymentUiState(state, { type: "PAYMENT_PAID" });
  check(state.phase === "paid" && state.canRetry === false, "Transitions to paid state with retry disabled");

  const disp = getPaymentStateDisplay("paid");
  check(disp.label === "Payment Verified", "Displays Payment Verified for paid state");

  const vmPaidPendingApproval = getConfirmationFlowViewModel({
    id: "reg_2",
    status: "pending",
    paymentState: "paid",
    paymentId: "pay_2",
    amount: 150,
    studentName: "Bob",
    studentEmail: "bob@test.com",
    createdAt: new Date().toISOString(),
    event: { name: "Hackathon" },
  });
  check(
    vmPaidPendingApproval.paymentStatus.label === "Paid · Awaiting Approval" &&
      vmPaidPendingApproval.qrPassState === "locked_pending",
    "Keeps payment confirmation separate from organizer approval",
  );
}

// 3. Payment failure, cancel, and timeout states + 4. Retry behavior
{
  console.log("\n[Test 3-4] Payment failure, cancel, timeout, and retry behavior");
  let state = createInitialPaymentUiState();
  state = reducePaymentUiState(state, {
    type: "ORDER_CREATED",
    registrationId: "reg_retry",
    accessToken: "tok_retry",
    orderId: "order_retry",
    amountMinor: 10000,
  });

  const cancelled = reducePaymentUiState(state, { type: "CHECKOUT_CANCELLED" });
  check(
    cancelled.phase === "cancelled" && cancelled.canRetry === true,
    "Cancelled checkout allows retry",
  );

  const timedOut = reducePaymentUiState(state, { type: "CHECKOUT_TIMEOUT" });
  check(
    timedOut.phase === "timeout" && timedOut.canRetry === true,
    "Checkout timeout allows retry",
  );

  const failedState = reducePaymentUiState(state, {
    type: "PAYMENT_FAILED",
    error: new Error("Bank declined transaction"),
  });
  check(
    failedState.phase === "failed" &&
      failedState.canRetry === true &&
      failedState.registrationId === "reg_retry" &&
      failedState.accessToken === "tok_retry",
    "Failed payment enables retry and preserves registrationId & accessToken",
  );

  const reset = reducePaymentUiState(failedState, { type: "RESET_FOR_RETRY" });
  check(
    reset.phase === "idle" && reset.error === "" && reset.registrationId === "reg_retry",
    "Reset for retry clears error while retaining registrationId",
  );
}

// 5. Safe display of provider errors
{
  console.log("\n[Test 5] Safe display of provider errors");
  const scrubbed = sanitizeClientPaymentError(
    new Error("Gateway error key_secret=abc123 rzp_live_SecretKey999\nstack trace"),
  );
  check(!scrubbed.includes("rzp_live_SecretKey999"), "Scrubs Razorpay live keys from UI error text");
  check(!scrubbed.includes("abc123"), "Scrubs key_secret from UI error text");
  check(scrubbed.includes("[REDACTED_KEY]"), "Replaces key with safe placeholder");

  const modeGateway = getCheckoutMode({
    eventFee: 150,
    isWaitlist: false,
    gatewayConfig: { provider: "razorpay", configured: true, keyId: "rzp_test_123", manualFallbackEnabled: true },
  });
  check(modeGateway === "razorpay", "Selects razorpay mode when gateway configured");

  const modeManual = getCheckoutMode({
    eventFee: 150,
    isWaitlist: false,
    gatewayConfig: { provider: "razorpay", configured: false, keyId: null, manualFallbackEnabled: true },
  });
  check(modeManual === "manual", "Falls back to manual mode when gateway unconfigured");
}

// 6. Refunded & disputed confirmation view-model states + no secret values in frontend source
{
  console.log("\n[Test 6] Refund/dispute states and client secret exclusion audit");
  const vmRefunded = getConfirmationFlowViewModel({
    id: "reg_3",
    status: "approved",
    paymentState: "refunded",
    amount: 150,
    studentName: "Cara",
    studentEmail: "cara@test.com",
    createdAt: new Date().toISOString(),
    event: { name: "Hackathon" },
  });
  check(vmRefunded.paymentStatus.label === "Payment Refunded", "Displays refunded state cleanly");

  const vmDisputed = getConfirmationFlowViewModel({
    id: "reg_4",
    status: "approved",
    paymentState: "disputed",
    amount: 150,
    studentName: "Dan",
    studentEmail: "dan@test.com",
    createdAt: new Date().toISOString(),
    event: { name: "Hackathon" },
  });
  check(vmDisputed.paymentStatus.label === "Payment Disputed", "Displays disputed state cleanly");

  const rootDir = path.resolve(__dirname, "..");
  const filesToAudit = [
    "app/register/[clubSlug]/RegisterForm.tsx",
    "features/registrations/RegistrationStatusCard.tsx",
    "features/admin-dashboard/AdminReconciliationPanel.tsx",
    "lib/api/payments.ts",
    "lib/payment-flow.js",
    "lib/razorpay-checkout.ts",
  ];
  for (const rel of filesToAudit) {
    const src = fs.readFileSync(path.join(rootDir, rel), "utf8");
    check(
      !src.includes("RAZORPAY_KEY_SECRET") &&
        !src.includes("RAZORPAY_WEBHOOK_SECRET") &&
        !src.includes("NEXT_PUBLIC_RAZORPAY_KEY_SECRET"),
      `${rel} never references or exposes payment secrets`,
    );
  }
}

console.log(`\n${"=".repeat(56)}`);
if (failed === 0) {
  console.log(`✅ ALL ${passed} FRONTEND PAYMENT FLOW TESTS PASSED`);
} else {
  console.error(`❌ ${failed} TESTS FAILED, ${passed} passed`);
  process.exit(1);
}
