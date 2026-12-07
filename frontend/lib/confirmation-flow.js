/**
 * Pure view-model and downloadable receipt builder for the participant registration
 * confirmation & status flow (/status/[id]).
 * Kept framework-agnostic so both React UI and Node tests can execute it.
 */

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatReceiptDate(isoValue) {
  if (!isoValue) return "—";
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getPaymentVerificationSummary(data) {
  const amount = Number(data?.amount ?? 0);
  const isFree = !Number.isFinite(amount) || amount <= 0;
  const hasProof = Boolean(data?.paymentScreenshot);
  const paymentState = data?.paymentState;
  const isGatewayFlow = Boolean(data?.paymentId) || (!hasProof && !isFree && paymentState && paymentState !== "manual_review");

  if (paymentState === "refunded") {
    return {
      label: "Payment Refunded",
      badgeClass: "pill-chip",
      summary: "Your payment has been refunded. Entry pass access is disabled.",
    };
  }

  if (paymentState === "disputed") {
    return {
      label: "Payment Disputed",
      badgeClass: "badge-rejected",
      summary: "A payment dispute is active for this registration. Entry pass access is suspended.",
    };
  }

  if (paymentState === "failed" && data?.status !== "approved") {
    return {
      label: "Payment Failed",
      badgeClass: "badge-rejected",
      summary: "Your online payment attempt did not succeed. Retry payment below to continue.",
    };
  }

  if (paymentState === "manual_review" && isGatewayFlow) {
    return {
      label: "Reconciliation In Progress",
      badgeClass: "badge-pending",
      summary: "Your payment is queued for verification and reconciliation by organizers.",
    };
  }

  switch (data?.status) {
    case "approved":
      return {
        label: isFree ? "Confirmed (Free Entry)" : "Payment Verified",
        badgeClass: "badge-approved",
        summary: isFree
          ? "No payment required. Your registration is confirmed and your QR pass is active."
          : `Payment of ₹${amount} verified. Your registration is confirmed and your QR pass is active.`,
      };
    case "needs_correction":
      return {
        label: data?.promotedAt ? "Payment Proof Needed" : "Correction Requested",
        badgeClass: "badge-pending",
        summary: data?.promotedAt
          ? "Promoted from waitlist. Complete payment verification below to confirm your seat."
          : "Reviewer requested an updated payment screenshot or transaction reference.",
      };
    case "resubmitted":
      return {
        label: "Re-verification Pending",
        badgeClass: "badge-pending",
        summary: "Your updated payment proof was received and is queued for re-verification.",
      };
    case "under_review":
      return {
        label: "Under Verification",
        badgeClass: "badge-pending",
        summary: "A reviewer is actively verifying your submitted payment details.",
      };
    case "waitlisted":
      return {
        label: hasProof ? "Waitlisted (Proof Attached)" : "Waitlisted (Payment Deferred)",
        badgeClass: "pill-chip",
        summary: hasProof
          ? "Waitlist spot saved with payment proof. Verification runs automatically if promoted."
          : "Waitlist spot saved without upfront payment. You will be prompted to pay if promoted.",
      };
    case "rejected":
      return {
        label: "Verification Failed",
        badgeClass: "badge-rejected",
        summary:
          data?.rejectionReason ||
          "Payment verification could not be confirmed for this submission.",
      };
    case "cancelled":
      return {
        label: "Registration Cancelled",
        badgeClass: "pill-chip",
        summary:
          data?.cancellationReason ||
          "This registration has been cancelled and any reserved seat released.",
      };
    case "pending":
    default:
      if (paymentState === "paid") {
        return {
          label: "Paid · Awaiting Approval",
          badgeClass: "badge-approved",
          summary: `Payment of ₹${amount} confirmed via gateway. Awaiting organizer approval for your QR pass.`,
        };
      }
      if (isGatewayFlow) {
        return {
          label: "Payment verification pending",
          badgeClass: "badge-pending",
          summary: "Payment verification pending. Once confirmed by the gateway webhook, your registration moves to organizer review.",
        };
      }
      return {
        label: isFree ? "Confirmation Pending" : "Pending Payment Verification",
        badgeClass: "badge-pending",
        summary: isFree
          ? "Submission received and awaiting final organizer approval."
          : `Payment receipt for ₹${amount} received and queued for PR team verification.`,
      };
  }
}

function getWhatHappensNextSteps(data) {
  switch (data?.status) {
    case "approved":
      return [
        "Download your QR Entry Pass image or confirmation receipt for offline access.",
        "Present your QR code or Registration Number at the event check-in desk.",
        "If your plans change, cancel your registration below to release your seat to the waitlist.",
      ];
    case "waitlisted":
      return [
        "Keep this page open or save your Registration ID and Access Token to check queue movement.",
        "If an approved seat is cancelled/rejected or capacity expands, you are promoted automatically in FIFO order.",
        "You will receive an email notification as soon as you are promoted off the waitlist.",
      ];
    case "needs_correction":
      return [
        "Review the note from the verification team above.",
        "Submit a clear UPI screenshot or corrected UTR using the resubmission form.",
        "Once re-submitted, your entry returns to the priority verification queue immediately.",
      ];
    case "resubmitted":
      return [
        "Your updated payment details are in the priority verification queue.",
        "Keep this page open for live automatic updates—no refresh required.",
        "Once verified, your QR Entry Pass and Registration Number will unlock right here and via email.",
      ];
    case "rejected":
      return [
        "Review the rejection reason provided above.",
        "Re-apply using the button below with a clear UPI payment screenshot and valid UTR.",
        "Reach out to the organizing club if you believe a verified payment was declined in error.",
      ];
    case "cancelled":
      return [
        "Your registration is closed and your spot has been freed for other participants.",
        "Download your cancellation receipt below for your records if needed.",
        "Browse the Clubs Directory anytime to register for other upcoming events.",
      ];
    case "pending":
    case "under_review":
    default:
      return [
        "A club PR reviewer is verifying your submitted payment proof and UTR.",
        "Keep this confirmation page open or save your Registration ID & Access Token to check anytime on Lookup Pass.",
        "Once approved, your official Registration Number and QR Entry Pass unlock automatically here and by email.",
      ];
  }
}

function getProgressSteps(status) {
  if (status === "approved") {
    return [
      { key: "submitted", label: "Submitted", state: "done" },
      { key: "verification", label: "Verified", state: "done" },
      { key: "pass", label: "QR Pass Active", state: "done" },
    ];
  }
  if (status === "waitlisted") {
    return [
      { key: "submitted", label: "Waitlisted", state: "done" },
      { key: "verification", label: "Awaiting Seat", state: "current" },
      { key: "pass", label: "QR Pass Locked", state: "upcoming" },
    ];
  }
  if (status === "needs_correction") {
    return [
      { key: "submitted", label: "Submitted", state: "done" },
      { key: "verification", label: "Action Needed", state: "warning" },
      { key: "pass", label: "QR Pass Locked", state: "upcoming" },
    ];
  }
  if (status === "rejected" || status === "cancelled") {
    return [
      { key: "submitted", label: "Submitted", state: "done" },
      {
        key: "verification",
        label: status === "cancelled" ? "Cancelled" : "Not Verified",
        state: "error",
      },
      { key: "pass", label: "Unavailable", state: "upcoming" },
    ];
  }
  return [
    { key: "submitted", label: "Submitted", state: "done" },
    { key: "verification", label: "Verifying Payment", state: "current" },
    { key: "pass", label: "QR Pass Locked", state: "upcoming" },
  ];
}

function getConfirmationFlowViewModel(data, options = {}) {
  const registrationId = String(data?.id || "");
  const accessToken =
    typeof options.accessToken === "string" ? options.accessToken.trim() : "";
  const justSubmitted = Boolean(options.justSubmitted);
  const paymentStatus = getPaymentVerificationSummary(data);
  const steps = getProgressSteps(data?.status);
  const whatHappensNext = getWhatHappensNextSteps(data);

  let qrPassState = "locked_pending";
  if (data?.status === "approved") {
    qrPassState = "ready";
  } else if (data?.status === "waitlisted") {
    qrPassState = "locked_waitlist";
  } else if (data?.status === "rejected" || data?.status === "cancelled") {
    qrPassState = "unavailable";
  }

  return {
    registrationId,
    accessToken,
    justSubmitted,
    paymentStatus,
    steps,
    whatHappensNext,
    qrPassState,
  };
}

function buildConfirmationReceiptHtml(data, options = {}) {
  const vm = getConfirmationFlowViewModel(data, options);
  const qrCodeDataUrl =
    typeof options.qrCodeDataUrl === "string" ? options.qrCodeDataUrl : "";
  const amount = Number(data?.amount ?? 0);
  const feeDisplay =
    !Number.isFinite(amount) || amount <= 0 ? "Free" : `₹${amount}`;
  const eventDateDisplay = formatReceiptDate(data?.event?.date);
  const submittedDisplay = formatReceiptDate(data?.createdAt);
  const nextItemsHtml = vm.whatHappensNext
    .map((step) => `<li>${escapeHtml(step)}</li>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Registration Confirmation — ${escapeHtml(data?.event?.name || "Zephyr Event")}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f4f4f5; color: #18181b; margin: 0; padding: 24px; }
    .card { max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px; overflow: hidden; }
    .header { background: #09090b; color: #ffffff; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; }
    .brand { font-family: monospace; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #a1a1aa; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; font-family: monospace; font-size: 11px; font-weight: 700; text-transform: uppercase; background: #27272a; color: #fafafa; }
    .section { padding: 20px 24px; border-top: 1px solid #f4f4f5; }
    h1 { margin: 6px 0 0 0; font-size: 20px; }
    h2 { margin: 0 0 10px 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #71717a; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 6px 0; border-bottom: 1px solid #f4f4f5; vertical-align: top; }
    td.label { color: #71717a; width: 40%; }
    td.value { font-weight: 600; text-align: right; word-break: break-all; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .qr-box { text-align: center; background: #fafafa; border: 1px dashed #d4d4d8; border-radius: 8px; padding: 16px; }
    .qr-box img { width: 180px; height: 180px; }
    ol { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.6; color: #3f3f46; }
    .footer { background: #fafafa; padding: 14px 24px; font-size: 11px; color: #71717a; text-align: center; }
    @media print { body { background: #fff; padding: 0; } .card { border: none; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <div class="brand">Zephyr Event Confirmation &amp; Receipt</div>
        <h1>${escapeHtml(data?.event?.name || "Event Registration")}</h1>
      </div>
      <span class="badge">${escapeHtml(vm.paymentStatus.label)}</span>
    </div>

    <div class="section">
      <h2>Participant &amp; Credentials</h2>
      <table>
        <tr><td class="label">Registration ID</td><td class="value mono">${escapeHtml(vm.registrationId || "—")}</td></tr>
        ${vm.accessToken ? `<tr><td class="label">Access Token</td><td class="value mono">${escapeHtml(vm.accessToken)}</td></tr>` : ""}
        ${data?.regNo ? `<tr><td class="label">Official Reg No</td><td class="value mono">${escapeHtml(data.regNo)}</td></tr>` : ""}
        <tr><td class="label">Participant Name</td><td class="value">${escapeHtml(data?.studentName || "—")}</td></tr>
        <tr><td class="label">Email</td><td class="value">${escapeHtml(data?.studentEmail || "—")}</td></tr>
        ${data?.college ? `<tr><td class="label">Institution</td><td class="value">${escapeHtml(data.college)}</td></tr>` : ""}
      </table>
    </div>

    <div class="section">
      <h2>Event &amp; Payment Verification</h2>
      <table>
        ${data?.club?.name ? `<tr><td class="label">Organizing Club</td><td class="value">${escapeHtml(data.club.name)}</td></tr>` : ""}
        ${data?.event?.venue ? `<tr><td class="label">Venue</td><td class="value">${escapeHtml(data.event.venue)}</td></tr>` : ""}
        <tr><td class="label">Event Date</td><td class="value">${escapeHtml(eventDateDisplay)}</td></tr>
        <tr><td class="label">Verification Status</td><td class="value">${escapeHtml(vm.paymentStatus.label)}</td></tr>
        <tr><td class="label">Amount</td><td class="value mono">${escapeHtml(feeDisplay)}</td></tr>
        ${data?.utr ? `<tr><td class="label">UTR / Reference</td><td class="value mono">${escapeHtml(data.utr)}</td></tr>` : ""}
        <tr><td class="label">Submitted At</td><td class="value">${escapeHtml(submittedDisplay)}</td></tr>
      </table>
    </div>

    ${
      data?.status === "approved" && qrCodeDataUrl
        ? `<div class="section">
            <h2>QR Entry Pass</h2>
            <div class="qr-box">
              <img src="${escapeHtml(qrCodeDataUrl)}" alt="Entry Pass QR Code" />
              <div class="mono" style="margin-top:8px;font-weight:700;">${escapeHtml(data?.regNo || "CONFIRMED")}</div>
            </div>
          </div>`
        : ""
    }

    <div class="section">
      <h2>What Happens Next?</h2>
      <ol>${nextItemsHtml}</ol>
    </div>

    <div class="footer">
      Keep your Registration ID and Access Token to track live updates or retrieve your pass anytime.
    </div>
  </div>
</body>
</html>`;
}

module.exports = {
  escapeHtml,
  getConfirmationFlowViewModel,
  buildConfirmationReceiptHtml,
};
