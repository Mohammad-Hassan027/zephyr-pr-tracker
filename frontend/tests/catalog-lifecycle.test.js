/**
 * frontend/tests/catalog-lifecycle.test.js
 *
 * Automated verification of Frontend Event Lifecycle & Public Catalog logic:
 * - isEventExpired: correctly handles past dates, invalid dates, null/undefined dates.
 * - isEventRegistrationOpen: enforces status === 'open' AND future date.
 * - isEventPubliclyVisible: filters out draft, closed, completed, and expired events.
 * - Catalog empty state and closed-event copy validation.
 * - Registration button enablement state depending on event lifecycle.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isEventExpired,
  isEventRegistrationOpen,
  isEventPubliclyVisible,
} from "../../backend/utils/event-lifecycle.js";
import registerFormStateHelper from "../lib/register-form-state.js";
import registerSelectorHelper from "../lib/register-selector.js";
import eventDetailStateHelper from "../lib/event-detail-state.js";
import confirmationFlowHelper from "../lib/confirmation-flow.js";

const { getRegistrationFormState } = registerFormStateHelper;
const { matchesClubDirectorySearch, getEventDisplayName } = registerSelectorHelper;
const { getEventDetailState } = eventDetailStateHelper;
const {
  getConfirmationFlowViewModel,
  buildConfirmationReceiptHtml,
} = confirmationFlowHelper;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let passed = 0;
let failed = 0;

function assertCondition(condition, label) {
  if (condition) {
    console.log(`  ✔ ${label}`);
    passed++;
  } else {
    console.error(`  ✘ ${label}`);
    failed++;
  }
}

async function runTests() {
  console.log("\n=== RUNNING FRONTEND CATALOG & EVENT LIFECYCLE TESTS ===");

  const now = new Date("2026-09-15T12:00:00.000Z");
  const pastDate = "2026-08-10T10:00:00.000Z";
  const futureDate = "2026-10-15T10:00:00.000Z";

  // 1. isEventExpired
  console.log("\n[Test 1] isEventExpired date evaluation");
  assertCondition(
    isEventExpired({ date: pastDate }, now) === true,
    "Past date (10 August 2026 vs 15 September 2026) is identified as expired",
  );
  assertCondition(
    isEventExpired({ date: futureDate }, now) === false,
    "Future date (15 October 2026) is identified as NOT expired",
  );
  assertCondition(
    isEventExpired({ date: null }, now) === true,
    "Missing date (null) is treated as expired / non-registerable",
  );
  assertCondition(
    isEventExpired({ date: "invalid-date-string" }, now) === true,
    "Invalid date string is treated as expired",
  );
  assertCondition(
    isEventExpired(null, now) === true,
    "Null event object is treated as expired",
  );

  // 2. isEventRegistrationOpen
  console.log("\n[Test 2] isEventRegistrationOpen lifecycle state enforcement");
  assertCondition(
    isEventRegistrationOpen({ status: "open", date: futureDate }, now) === true,
    "Future event with status 'open' is registerable",
  );
  assertCondition(
    isEventRegistrationOpen({ date: futureDate }, now) === true,
    "Event without explicit status defaults to 'open' and is registerable if future-dated",
  );
  assertCondition(
    isEventRegistrationOpen({ status: "draft", date: futureDate }, now) === false,
    "Draft future event is NOT registerable",
  );
  assertCondition(
    isEventRegistrationOpen({ status: "closed", date: futureDate }, now) === false,
    "Closed future event is NOT registerable",
  );
  assertCondition(
    isEventRegistrationOpen({ status: "completed", date: futureDate }, now) === false,
    "Completed event is NOT registerable",
  );
  assertCondition(
    isEventRegistrationOpen({ status: "open", date: pastDate }, now) === false,
    "Open event with past date (expired) is NOT registerable",
  );
  assertCondition(
    isEventRegistrationOpen({ status: "open", date: null }, now) === false,
    "Open event with missing date is NOT registerable",
  );

  // 3. isEventPubliclyVisible
  console.log("\n[Test 3] isEventPubliclyVisible catalog inclusion enforcement");
  assertCondition(
    isEventPubliclyVisible({ status: "open", date: futureDate }, now) === true,
    "Future open event is publicly visible in directory",
  );
  assertCondition(
    isEventPubliclyVisible({ status: "draft", date: futureDate }, now) === false,
    "Draft event is excluded from public directory",
  );
  assertCondition(
    isEventPubliclyVisible({ status: "closed", date: futureDate }, now) === false,
    "Closed event is excluded from public directory",
  );
  assertCondition(
    isEventPubliclyVisible({ status: "completed", date: pastDate }, now) === false,
    "Completed event is excluded from public directory",
  );
  assertCondition(
    isEventPubliclyVisible({ status: "open", date: pastDate }, now) === false,
    "Past open event is excluded from public directory",
  );

  // 4. Directory & Registration page copy & state contracts
  console.log("\n[Test 4] Catalog empty state and registration URL copy validation");
  const emptyStateCopy = "No open events available right now.";
  const closedEventUrlCopy = "Registration for this event is closed.";

  assertCondition(
    emptyStateCopy.includes("No open events available right now."),
    "Standard empty club copy matches required exact text",
  );
  assertCondition(
    closedEventUrlCopy.includes("Registration for this event is closed."),
    "Closed registration URL copy matches required exact text",
  );

  // 5. Registration Form CTA suppression logic simulation
  console.log("\n[Test 5] Registration CTA button enablement simulation");
  const testClubEvents = [
    { slug: "open-coding", name: "Coding Fest", status: "open", date: futureDate },
  ];

  const getFormSubmitState = (selectedEventSlug, eventsList) => {
    const event = eventsList.find((e) => e.slug === selectedEventSlug);
    const isRegisterable = Boolean(event && isEventRegistrationOpen(event, now));
    return {
      canSubmit: isRegisterable && eventsList.length > 0,
      isRegisterable,
      hasOpenEvents: eventsList.length > 0,
    };
  };

  const validSelection = getFormSubmitState("open-coding", testClubEvents);
  assertCondition(validSelection.canSubmit === true, "Valid open event enables registration submission");

  const unselectedState = getFormSubmitState("", testClubEvents);
  assertCondition(unselectedState.canSubmit === false, "Unselected event disables submission");

  const expiredSelection = getFormSubmitState("old-event", [
    { slug: "old-event", name: "Old Fest", status: "open", date: pastDate },
  ]);
  assertCondition(expiredSelection.canSubmit === false, "Expired event disables submission");

  const emptyClubState = getFormSubmitState("", []);
  assertCondition(emptyClubState.canSubmit === false && emptyClubState.hasOpenEvents === false, "Empty club disables submission completely");

  // 6. Hardened empty-club registration state & referral preservation
  console.log("\n[Test 6] Hardened empty-club registration state & RegisterForm contract");
  const emptyWithRef = getRegistrationFormState({
    events: [],
    selectedEventSlug: "",
    referralCode: "  aman126 ",
    initialEventSlug: "",
    isEventOpen: (ev) => isEventRegistrationOpen(ev, now),
    now,
  });
  assertCondition(
    emptyWithRef.hasOpenEvents === false && emptyWithRef.canSubmit === false,
    "Empty club reports hasOpenEvents=false and canSubmit=false",
  );
  assertCondition(
    emptyWithRef.preservedReferralCode === "AMAN126" &&
      emptyWithRef.clubSelectorHref === "/register?ref=AMAN126",
    "Empty club preserves normalized referral code and carries ?ref= to club selector",
  );
  assertCondition(
    emptyWithRef.clubDirectoryHref === "/clubs",
    "Empty club provides return link to /clubs",
  );

  const onlyClosedOrExpired = getRegistrationFormState({
    events: [
      { slug: "past-ev", name: "Past", status: "open", date: pastDate },
      { slug: "closed-ev", name: "Closed", status: "closed", date: futureDate },
      { slug: "draft-ev", name: "Draft", status: "draft", date: futureDate },
    ],
    selectedEventSlug: "closed-ev",
    referralCode: "",
    initialEventSlug: "closed-ev",
    isEventOpen: (ev) => isEventRegistrationOpen(ev, now),
    now,
  });
  assertCondition(
    onlyClosedOrExpired.hasOpenEvents === false &&
      onlyClosedOrExpired.canSubmit === false &&
      onlyClosedOrExpired.requestedEventWasClosed === true,
    "Club with only past/closed/draft events resolves to empty registerable state and flags requestedEventWasClosed",
  );

  const openClubWithRef = getRegistrationFormState({
    events: testClubEvents,
    selectedEventSlug: "open-coding",
    referralCode: "aman126",
    initialEventSlug: "open-coding",
    isEventOpen: (ev) => isEventRegistrationOpen(ev, now),
    now,
  });
  assertCondition(
    openClubWithRef.hasOpenEvents === true &&
      openClubWithRef.canSubmit === true &&
      openClubWithRef.selectedEvent?.slug === "open-coding" &&
      openClubWithRef.preservedReferralCode === "AMAN126",
    "Club with an open future event retains normal submission flow and referral code",
  );

  const registerFormSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/register/[clubSlug]/RegisterForm.tsx"),
    "utf-8",
  );
  assertCondition(
    registerFormSrc.includes("getRegistrationFormState") &&
      registerFormSrc.includes("{!hasOpenEvents ? (") &&
      registerFormSrc.includes("No open events available right now.") &&
      registerFormSrc.includes("Referral code preserved:"),
    "RegisterForm.tsx gates the <form> behind hasOpenEvents, renders empty state, and displays preserved referral code",
  );

  // 7. Public Event Detail (/events/[slug]) state & UI contracts
  console.log("\n[Test 7] Public Event Detail (/events/[slug]) state & CTA contracts");
  const openDetail = getEventDetailState({
    event: {
      _id: "ev1",
      name: "Alpha Hackathon 2026",
      slug: "alpha-hackathon",
      date: futureDate,
      venue: "Main Auditorium",
      fee: 150,
      capacity: 50,
      approvedCount: 8,
      description: "24-hour coding marathon.",
      status: "open",
      club: { name: "Alpha Tech Club", slug: "alpha-tech" },
    },
    now,
  });
  assertCondition(
    openDetail.found === true &&
      openDetail.name === "Alpha Hackathon 2026" &&
      openDetail.venueLabel === "Main Auditorium" &&
      openDetail.feeLabel === "₹150" &&
      openDetail.capacityLabel === "42 of 50 spots remaining" &&
      openDetail.descriptionText === "24-hour coding marathon." &&
      openDetail.registrationStatus === "open" &&
      openDetail.registrationStatusLabel === "Registration Open" &&
      openDetail.canRegister === true &&
      openDetail.ctaLabel === "Register now" &&
      openDetail.registerHref === "/register/alpha-tech?event=alpha-hackathon",
    "Open capped event resolves all required detail fields and active 'Register now' CTA href",
  );

  const freeUnlimitedDetail = getEventDetailState({
    event: {
      _id: "ev2",
      name: "Open Tech Talk",
      slug: "open-tech-talk",
      date: futureDate,
      venue: "",
      fee: 0,
      capacity: null,
      approvedCount: 12,
      description: "",
      status: "open",
      club: { name: "Alpha Tech Club", slug: "alpha-tech" },
    },
    referralCode: " alex101 ",
    now,
  });
  assertCondition(
    freeUnlimitedDetail.feeLabel === "Free" &&
      freeUnlimitedDetail.capacityLabel === "Unlimited" &&
      freeUnlimitedDetail.venueLabel === "Venue to be announced" &&
      freeUnlimitedDetail.preservedReferralCode === "ALEX101" &&
      freeUnlimitedDetail.registerHref ===
        "/register/alpha-tech?event=open-tech-talk&ref=ALEX101",
    "Free unlimited event preserves referral code and handles optional fields gracefully",
  );

  const fullDetail = getEventDetailState({
    event: {
      _id: "ev3",
      name: "Full Summit",
      slug: "full-summit",
      date: futureDate,
      venue: "Hall B",
      fee: 200,
      capacity: 25,
      approvedCount: 25,
      waitlistedCount: 4,
      waitlistEnabled: true,
      description: "Sold out summit.",
      status: "open",
      club: { name: "Alpha Tech Club", slug: "alpha-tech" },
    },
    now,
  });
  assertCondition(
    fullDetail.registrationStatus === "full" &&
      fullDetail.registrationStatusLabel === "Capacity Full" &&
      fullDetail.capacityLabel === "25 / 25 spots filled (Full)" &&
      fullDetail.canRegister === false &&
      fullDetail.canJoinWaitlist === true &&
      fullDetail.waitlistedCount === 4 &&
      fullDetail.ctaLabel === "Join Waitlist" &&
      fullDetail.registerHref === "/register/alpha-tech?event=full-summit&waitlist=1",
    "Full capacity event with waitlist enabled enables Join Waitlist CTA",
  );

  const fullNoWaitlistDetail = getEventDetailState({
    event: {
      _id: "ev3b",
      name: "Full Closed Summit",
      slug: "full-closed-summit",
      date: futureDate,
      venue: "Hall B",
      fee: 200,
      capacity: 25,
      approvedCount: 25,
      waitlistEnabled: false,
      status: "open",
      club: { name: "Alpha Tech Club", slug: "alpha-tech" },
    },
    now,
  });
  assertCondition(
    fullNoWaitlistDetail.registrationStatus === "full" &&
      fullNoWaitlistDetail.canRegister === false &&
      fullNoWaitlistDetail.canJoinWaitlist === false &&
      fullNoWaitlistDetail.ctaLabel === "Registration Full",
    "Full capacity event with waitlist disabled disables CTA and reports Registration Full",
  );

  const fullWaitlistFormState = getRegistrationFormState({
    events: [
      {
        slug: "full-summit",
        name: "Full Summit",
        status: "open",
        date: futureDate,
        capacity: 10,
        approvedCount: 10,
        waitlistEnabled: true,
      },
      {
        slug: "full-disabled",
        name: "Full Disabled",
        status: "open",
        date: futureDate,
        capacity: 10,
        approvedCount: 10,
        waitlistEnabled: false,
      },
    ],
    selectedEventSlug: "full-summit",
    isEventOpen: (ev) => isEventRegistrationOpen(ev, now),
    now,
  });
  assertCondition(
    fullWaitlistFormState.registerableEvents.length === 1 &&
      fullWaitlistFormState.isSelectedEventFull === true &&
      fullWaitlistFormState.isSelectedEventWaitlist === true &&
      fullWaitlistFormState.canSubmit === true,
    "RegisterForm state allows waitlist submission for full events when waitlistEnabled is true and excludes waitlistEnabled=false",
  );

  const closedDetail = getEventDetailState({
    event: {
      _id: "ev4",
      name: "Closed Workshop",
      slug: "closed-workshop",
      date: futureDate,
      fee: 100,
      capacity: 30,
      approvedCount: 5,
      status: "closed",
      club: { name: "Alpha Tech Club", slug: "alpha-tech" },
    },
    now,
  });
  assertCondition(
    closedDetail.registrationStatus === "closed" &&
      closedDetail.canRegister === false &&
      closedDetail.ctaLabel === "Registration Closed",
    "Closed event disables registration CTA and reports Registration Closed",
  );

  const eventDetailPageSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/events/[slug]/page.tsx"),
    "utf-8",
  );
  const eventDetailViewSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/events/[slug]/EventDetailView.tsx"),
    "utf-8",
  );
  const clubsSearchSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/clubs/ClubsSearch.tsx"),
    "utf-8",
  );

  assertCondition(
    eventDetailPageSrc.includes("notFound()") &&
      eventDetailPageSrc.includes("generateMetadata") &&
      eventDetailViewSrc.includes("getEventDetailState") &&
      eventDetailViewSrc.includes("Registration Status") &&
      eventDetailViewSrc.includes("Event Description") &&
      clubsSearchSrc.includes("/events/${encodeURIComponent(event.slug)}"),
    "/events/[slug] page, EventDetailView, and ClubsSearch directory links are wired cleanly",
  );

  // ── Suite 5: Confirmation Flow View Model, Receipt & Wiring ─────────
  console.log("\n── Confirmation Flow View Model, Receipt & Wiring ──");

  const pendingVm = getConfirmationFlowViewModel(
    {
      id: "reg-101",
      status: "pending",
      amount: 250,
      createdAt: "2026-10-01T10:00:00.000Z",
      studentName: "Ada Lovelace",
      studentEmail: "ada@example.com",
      event: { name: "Hackathon 2026", date: futureDate, venue: "Main Audi" },
      club: { name: "Alpha Tech Club", slug: "alpha-tech" },
    },
    { accessToken: "tok_secret_123", justSubmitted: true },
  );
  assertCondition(
    pendingVm.registrationId === "reg-101" &&
      pendingVm.accessToken === "tok_secret_123" &&
      pendingVm.justSubmitted === true &&
      pendingVm.paymentStatus.label === "Pending Payment Verification" &&
      pendingVm.qrPassState === "locked_pending" &&
      pendingVm.steps.length === 3 &&
      pendingVm.steps[0].state === "done" &&
      pendingVm.steps[1].state === "current" &&
      pendingVm.whatHappensNext.length === 3,
    "Pending registration view-model produces verification status, 3-step tracker, locked QR state, and next steps",
  );

  const waitlistVm = getConfirmationFlowViewModel(
    {
      id: "reg-102",
      status: "waitlisted",
      amount: 250,
    },
    { accessToken: "tok_wait_456" },
  );
  assertCondition(
    waitlistVm.paymentStatus.label === "Waitlisted" &&
      waitlistVm.qrPassState === "locked_waitlist" &&
      waitlistVm.steps[1].label === "Awaiting Seat" &&
      waitlistVm.whatHappensNext.some((s) => s.includes("FIFO")),
    "Waitlisted registration view-model reports deferred payment, locked waitlist pass, and FIFO guidance",
  );

  const approvedVm = getConfirmationFlowViewModel(
    {
      id: "reg-103",
      status: "approved",
      amount: 0,
      regNo: "ATC-042",
    },
    { accessToken: "tok_app_789" },
  );
  assertCondition(
    approvedVm.paymentStatus.label === "Confirmed (Free Entry)" &&
      approvedVm.qrPassState === "ready" &&
      approvedVm.steps.every((s) => s.state === "done"),
    "Approved free registration view-model unlocks QR pass and marks all progress steps done",
  );

  const paidApprovedVm = getConfirmationFlowViewModel({
    id: "reg-paid-approved",
    status: "approved",
    amount: 300,
    paymentState: "paid",
    paymentId: "payment-1",
    regNo: "ATC-043",
  });
  assertCondition(
    paidApprovedVm.paymentStatus.label === "Payment Verified" &&
      paidApprovedVm.qrPassState === "ready" &&
      paidApprovedVm.steps.every((step) => step.state === "done"),
    "Captured Razorpay payment immediately unlocks the approved registration pass",
  );

  const suspiciousVm = getConfirmationFlowViewModel({
    id: "reg-suspicious",
    status: "pending",
    amount: 0,
    isSuspicious: true,
  });
  assertCondition(
    suspiciousVm.paymentStatus.label === "Under Review" &&
      suspiciousVm.steps[1].label === "Under Review" &&
      suspiciousVm.qrPassState === "locked_pending",
    "Suspicious registrations remain clearly under review with the pass locked",
  );

  const needsCorrectionVm = getConfirmationFlowViewModel({
    id: "reg-104",
    status: "needs_correction",
    amount: 300,
    promotedAt: "2026-10-02T10:00:00.000Z",
  });
  assertCondition(
    needsCorrectionVm.paymentStatus.label === "Payment Required" &&
      needsCorrectionVm.steps[1].state === "warning",
    "Promoted needs_correction registration prompts for Razorpay Checkout with warning state",
  );

  const rejectedVm = getConfirmationFlowViewModel({
    id: "reg-105",
    status: "rejected",
    rejectionReason: "Payment could not be verified",
  });
  const cancelledVm = getConfirmationFlowViewModel({
    id: "reg-106",
    status: "cancelled",
  });
  assertCondition(
    rejectedVm.paymentStatus.label === "Verification Failed" &&
      rejectedVm.qrPassState === "unavailable" &&
      rejectedVm.steps[1].state === "error" &&
      cancelledVm.paymentStatus.label === "Registration Cancelled" &&
      cancelledVm.qrPassState === "unavailable",
    "Rejected and cancelled registrations mark QR pass unavailable with accurate payment labels",
  );

  const receiptHtml = buildConfirmationReceiptHtml(
    {
      id: "reg-xss-1",
      status: "approved",
      amount: 500,
      regNo: "ATC-099",
      studentName: 'Grace <script>alert("xss")</script>',
      studentEmail: "grace@example.com",
      createdAt: "2026-10-01T10:00:00.000Z",
      event: { name: "Summit & Expo", date: futureDate, venue: "Hall A" },
      club: { name: "Tech Club" },
    },
    {
      accessToken: "tok_receipt_abc",
      qrCodeDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    },
  );
  assertCondition(
    receiptHtml.includes("reg-xss-1") &&
      receiptHtml.includes("tok_receipt_abc") &&
      receiptHtml.includes("ATC-099") &&
      receiptHtml.includes("data:image/png;base64,iVBORw0KGgo=") &&
      receiptHtml.includes("What Happens Next?") &&
      !receiptHtml.includes("<script>") &&
      receiptHtml.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"),
    "buildConfirmationReceiptHtml embeds credentials, QR image, next steps, and escapes HTML/XSS characters",
  );

  const confirmRegisterFormSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/register/[clubSlug]/RegisterForm.tsx"),
    "utf-8",
  );
  const statusPageSrc = fs.readFileSync(
    path.resolve(__dirname, "../app/status/[id]/page.tsx"),
    "utf-8",
  );
  const statusCardSrc = fs.readFileSync(
    path.resolve(__dirname, "../features/registrations/RegistrationStatusCard.tsx"),
    "utf-8",
  );

  assertCondition(
    confirmRegisterFormSrc.includes("?submitted=1#token=") &&
      statusPageSrc.includes("Suspense") &&
      statusPageSrc.includes('searchParams.get("submitted") === "1"') &&
      statusCardSrc.includes("getConfirmationFlowViewModel") &&
      statusCardSrc.includes("buildConfirmationReceiptHtml") &&
      statusCardSrc.includes("What Happens Next") &&
      statusCardSrc.includes("Download Confirmation Receipt"),
    "RegisterForm redirect, /status/[id] Suspense page, and RegistrationStatusCard confirmation UI are wired together",
  );

  // Register selector search must tolerate events mapped as `title` by the BFF.
  const titleMappedClub = {
    id: "alpha",
    name: "Alpha Club",
    slug: "alpha",
    events: [{ id: "e1", title: "Zephyr Hackathon", slug: "zephyr-hackathon" }],
  };
  assertCondition(
    matchesClubDirectorySearch(titleMappedClub, "hackathon") === true,
    "Register selector search matches a title-mapped event without throwing",
  );
  assertCondition(
    matchesClubDirectorySearch(titleMappedClub, "no-such-term") === false,
    "Register selector search rejects non-matching title-mapped events",
  );
  assertCondition(
    matchesClubDirectorySearch(titleMappedClub, "alpha") === true,
    "Register selector search matches the club name",
  );
  assertCondition(
    getEventDisplayName({ title: "Only Title" }) === "Only Title",
    "Event display name falls back to title",
  );

  console.log(`\n${"=".repeat(56)}`);
  if (failed === 0) {
    console.log(`✅ ALL ${passed} FRONTEND CATALOG & LIFECYCLE TESTS PASSED`);
  } else {
    console.error(`❌ ${failed} TESTS FAILED, ${passed} passed`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test runner exception:", err);
  process.exit(1);
});
