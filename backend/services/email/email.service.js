import { createEmailProvider } from "./providers/index.js";
import { notificationQueue } from "./notification-queue.service.js";
import { notificationOutboxWorker } from "./notification-outbox.service.js";
import * as templates from "./templates/index.js";

function extractClubId(registration, event, club) {
  return (
    club?._id ||
    club?.id ||
    event?.club?._id ||
    event?.club ||
    registration?.club?._id ||
    registration?.club ||
    null
  );
}

/**
 * Main Email Notification Service
 */
export class EmailService {
  /**
   * @param {Object} [options]
   * @param {import("./providers/email.provider.js").EmailProvider} [options.provider]
   */
  constructor(options = {}) {
    this.provider = options.provider || createEmailProvider();
    this.queue = options.queue || notificationQueue;
    this.hasCustomQueue = Boolean(options.queue);
  }

  /**
   * Set custom provider at runtime (useful in test suites)
   * @param {import("./providers/email.provider.js").EmailProvider} provider
   */
  setProvider(provider) {
    this.provider = provider;
    if (!this.hasCustomQueue) {
      notificationOutboxWorker.setProvider(provider);
    }
  }

  /**
   * Get active provider
   */
  getProvider() {
    return this.provider;
  }

  /**
   * Retrieves base frontend client URL
   */
  getClientOrigin() {
    const raw = process.env.CLIENT_ORIGIN || process.env.CLIENT_URL || "http://localhost:3000";
    return raw.split(",")[0].trim().replace(/\/+$/, "");
  }

  /**
   * Builds attendee status tracking URL
   * @param {string} registrationId
   * @param {string} [accessToken]
   * @returns {string}
   */
  getStatusUrl(registrationId, accessToken = null) {
    const origin = this.getClientOrigin();
    const base = `${origin}/status/${registrationId}`;
    return accessToken ? `${base}#token=${encodeURIComponent(accessToken)}` : base;
  }

  /**
   * Builds admin event management URL
   * @param {string} clubSlug
   * @param {string} eventSlug
   * @returns {string}
   */
  getAdminUrl(clubSlug, eventSlug) {
    const origin = this.getClientOrigin();
    if (clubSlug && eventSlug) {
      return `${origin}/admin/${clubSlug}/events/${eventSlug}`;
    }
    return `${origin}/admin`;
  }

  /**
   * Dispatches an email via durable MongoDB outbox (when available) or in-memory queue fallback.
   */
  async _dispatch({
    to,
    subject,
    html,
    text,
    from,
    replyTo,
    clubId = null,
    entityType,
    entityId,
    eventType,
    status,
    dedupKey,
    session = null,
  }) {
    if (!to || (Array.isArray(to) && to.length === 0)) {
      return {
        enqueued: false,
        reason: "missing_recipient_email",
        error: "Recipient email is missing or empty",
      };
    }

    const resolvedDedupKey =
      dedupKey ||
      this.queue.getDedupKey({
        entityType: entityType || "registration",
        entityId: entityId || String(to),
        eventType,
        status,
      });

    if (!this.hasCustomQueue && notificationOutboxWorker.shouldUseDurableOutbox()) {
      return notificationOutboxWorker.enqueue({
        clubId,
        entityType: entityType || "registration",
        entityId: entityId || String(to),
        eventType,
        recipient: to,
        dedupKey: resolvedDedupKey,
        payload: { subject, html, text, from, replyTo },
        session,
      });
    }

    const job = {
      entityType: entityType || "registration",
      entityId: entityId || String(to),
      eventType,
      status,
      dedupKey: resolvedDedupKey,
      handler: async () => {
        return this.provider.sendEmail({
          to,
          subject,
          html,
          text,
          from,
          replyTo,
          metadata: { entityId, eventType },
        });
      },
    };

    return this.queue.enqueue(job);
  }

  /**
   * 1. Registration Submitted
   */
  async sendRegistrationSubmitted(registration, event, club, options = {}) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const accessToken = options?.accessToken || null;
    const statusUrl = this.getStatusUrl(registration._id || registration.id, accessToken);
    const template = templates.buildRegistrationSubmittedTemplate({
      registration,
      event,
      club,
      statusUrl,
      accessToken,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "registration_submitted",
      status: registration.status || "pending",
    });
  }

  /**
   * 2. Payment Proof Resubmitted
   */
  async sendPaymentProofUploaded(registration, event, club) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildPaymentProofUploadedTemplate({
      registration,
      event,
      club,
      statusUrl,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "payment_proof_uploaded",
      status: registration.status || "resubmitted",
      dedupKey: `registration:${registration._id || registration.id}:resubmitted:${Date.now()}`,
    });
  }

  /**
   * 3. Registration Approved
   */
  async sendRegistrationApproved(registration, event, club) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildRegistrationApprovedTemplate({
      registration,
      event,
      club,
      statusUrl,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "registration_approved",
      status: "approved",
    });
  }

  /**
   * 4. Registration Rejected
   */
  async sendRegistrationRejected(registration, event, club, reason) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildRegistrationRejectedTemplate({
      registration,
      event,
      club,
      statusUrl,
      reason,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "registration_rejected",
      status: "rejected",
    });
  }

  /**
   * 5. Correction Requested
   */
  async sendCorrectionRequested(registration, event, club, correctionNote) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildCorrectionRequestedTemplate({
      registration,
      event,
      club,
      statusUrl,
      correctionNote,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "correction_requested",
      status: "needs_correction",
      dedupKey: `registration:${registration._id || registration.id}:needs_correction:${Date.now()}`,
    });
  }

  /**
   * 6. Event Capacity Nearly Full
   */
  async sendEventCapacityNearlyFull(event, club, capacityInfo, adminEmails = []) {
    if (!adminEmails || adminEmails.length === 0) return { enqueued: false, reason: "no_admin_recipients" };

    const adminUrl = this.getAdminUrl(club?.slug, event?.slug);
    const template = templates.buildEventCapacityNearlyFullTemplate({
      event,
      club,
      capacityInfo,
      adminUrl,
    });

    return this._dispatch({
      to: adminEmails,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(null, event, club),
      entityType: "event",
      entityId: String(event?._id || event?.id),
      eventType: "event_capacity_nearly_full",
      status: "warning",
    });
  }

  /**
   * 7. Event Closed / Full
   */
  async sendEventClosed(event, club, capacityInfo, adminEmails = []) {
    if (!adminEmails || adminEmails.length === 0) return { enqueued: false, reason: "no_admin_recipients" };

    const adminUrl = this.getAdminUrl(club?.slug, event?.slug);
    const template = templates.buildEventClosedTemplate({
      event,
      club,
      capacityInfo,
      adminUrl,
    });

    return this._dispatch({
      to: adminEmails,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(null, event, club),
      entityType: "event",
      entityId: String(event?._id || event?.id),
      eventType: "event_closed",
      status: "closed",
    });
  }

  /**
   * 8. Waitlist Promotion
   */
  async sendWaitlistPromotion(registration, event, club) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildWaitlistPromotionTemplate({
      registration,
      event,
      club,
      statusUrl,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "waitlist_promotion",
      status: "promoted",
    });
  }

  /**
   * 9. QR Entry Pass Generated
   */
  async sendQrEntryPassGenerated(registration, event, club, passDetails) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildQrEntryPassGeneratedTemplate({
      registration,
      event,
      club,
      statusUrl,
      passDetails,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "qr_entry_pass_generated",
      status: "pass_generated",
      dedupKey: `registration:${String(registration._id || registration.id)}:qr_pass_generated`,
    });
  }

  /**
   * 10. Registration Cancelled / Refund Status
   */
  async sendRegistrationCancelledOrRefunded(registration, event, club, refundDetails) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildRegistrationCancelledOrRefundedTemplate({
      registration,
      event,
      club,
      statusUrl,
      refundDetails,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: extractClubId(registration, event, club),
      entityType: "registration",
      entityId: String(registration._id || registration.id),
      eventType: "registration_cancelled",
      status: "cancelled",
    });
  }

  /**
   * 11. Online Payment Captured
   */
  async sendPaymentCaptured(registration, event, club, payment, _options = {}) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildPaymentCapturedTemplate({
      registration,
      event,
      club,
      statusUrl,
      payment,
    });

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: payment?.clubId || extractClubId(registration, event, club),
      entityType: "payment",
      entityId: String(payment?._id || registration._id || registration.id),
      eventType: "payment_captured",
      status: "captured",
      dedupKey: `payment:${String(payment?._id || registration._id)}:captured`,
    });
  }

  /**
   * 12. Payment Refunded or Disputed
   */
  async sendPaymentRefundOrDispute(registration, event, club, payment, reason = "", options = {}) {
    if (!registration?.studentEmail) {
      return { enqueued: false, reason: "missing_recipient_email" };
    }

    const statusUrl = this.getStatusUrl(registration._id || registration.id);
    const template = templates.buildPaymentRefundedTemplate({
      registration,
      event,
      club,
      statusUrl,
      payment,
      reason,
    });

    const eventType = payment?.status === "disputed" ? "payment_disputed" : "payment_refunded";
    const latestRefundId =
      options?.refundId ||
      (Array.isArray(payment?.refundIds) && payment.refundIds.length > 0
        ? payment.refundIds[payment.refundIds.length - 1]
        : null);
    const dedupSuffix =
      eventType === "payment_disputed"
        ? options?.disputeId || payment?.disputeId || options?.providerEventId || "dispute"
        : latestRefundId || payment?.refundIds?.length || 0;

    return this._dispatch({
      to: registration.studentEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      clubId: payment?.clubId || extractClubId(registration, event, club),
      entityType: "payment",
      entityId: String(payment?._id || registration._id || registration.id),
      eventType,
      status: payment?.status || "refunded",
      dedupKey: `payment:${String(payment?._id || registration._id)}:${eventType}:${dedupSuffix}`,
    });
  }
}

export const emailService = new EmailService();
export default emailService;