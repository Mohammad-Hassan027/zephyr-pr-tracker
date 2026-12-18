/**
 * Shared Common & Pagination Types
 */
export type PaginatedResponse<T> = {
  items: T[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
};

/**
 * Event Domain Types
 */
export type EventRegistrationStatus =
  | "open"
  | "full"
  | "closed"
  | "completed"
  | "expired"
  | "draft";

export type EventClubSummary = {
  _id?: string;
  name: string;
  slug: string;
};

export type CapacityHistoryEntry = {
  _id?: string;
  action: "capacity_created" | "capacity_updated" | "capacity_override";
  previousCapacity: number | null;
  newCapacity: number | null;
  approvedCountAtChange: number;
  reason: string;
  performedBy?: string | null;
  isOverride?: boolean;
  timestamp: string;
};

export type EventItem = {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  venue?: string;
  fee?: number;
  date?: string | null;
  time?: string | null;
  eventType?: string;
  category?: string;
  format?: string;
  prize?: string;
  teamSize?: string;
  registrationDeadline?: string | null;
  expectations?: string;
  rules?: string;
  perks?: string;
  contactInfo?: string;
  capacity: number | null;
  approvedCount?: number;
  waitlistedCount?: number;
  waitlistEnabled?: boolean;
  status?: "draft" | "open" | "closed" | "completed";
  club?: EventClubSummary | string;
  registrationStatus?: EventRegistrationStatus;
  remainingCapacity?: number | null;
  isFull?: boolean;
  capacityHistory?: CapacityHistoryEntry[];
};

export type EventCapacityInfo = {
  capacity: number | null;
  approvedCount: number;
  remaining: number | null;
  isFull: boolean;
};

export type HistoryItem = {
  action: string;
  status: string;
  performedBy?: string | null;
  note?: string | null;
  changes?: Record<string, any> | null;
  timestamp: string;
};

export type PaymentState =
  | "not_required"
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "disputed"
  | "manual_review";

export type PaymentStatus =
  | "created"
  | "checkout_started"
  | "authorized"
  | "captured"
  | "failed"
  | "cancelled"
  | "refunded"
  | "partially_refunded"
  | "disputed"
  | "reconciliation_required";

export type WorkflowStatus =
  | "pending"
  | "waitlisted"
  | "approved"
  | "rejected"
  | "cancelled"
  | "needs_correction"
  | "resubmitted"
  | "under_review";

/**
 * Registration Domain Types
 */
export type RegistrationStatus = {
  id?: string;
  status: WorkflowStatus;
  paymentState?: PaymentState;
  paymentId?: string | null;
  paidAt?: string | null;
  rejectionReason: string | null;
  correctionNote?: string | null;
  lastCorrectionRequestedAt?: string | null;
  resubmittedAt?: string | null;
  waitlistedAt?: string | null;
  promotedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  waitlistPosition?: number | null;
  history?: HistoryItem[];
  regNo: string | null;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  utr?: string;
  paymentScreenshot?: string;
  createdAt: string;
  event: {
    name: string;
    slug: string;
    date?: string;
    venue?: string;
    fee?: number;
    description?: string;
    capacity?: number | null;
    approvedCount?: number;
    waitlistedCount?: number;
  };
  club?: {
    name: string;
    slug: string;
    email: string;
  };
};

export type UploadSignature = {
  timestamp: number;
  signature: string;
  api_key: string;
  cloud_name: string;
  folder: string;
  upload_preset: string;
  resource_type: "image";
  allowed_formats: string[];
  max_file_size: number;
};

export type CloudinaryUploadResponse = {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
};

export type SubmitRegistrationForm = {
  studentName: string;
  studentEmail: string;
  studentPhone: string;
  college: string;
  amount: string;
  utr?: string;
  eventSlug: string;
  clubSlug?: string;
  referralCode: string;
  paymentScreenshot?: string;
  paymentScreenshotPublicId?: string;
  joinWaitlist?: boolean;
  paymentMethod?: "razorpay" | "manual";
};

export type ResubmitRegistrationForm = {
  studentName?: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  utr?: string;
  paymentScreenshot?: string;
  paymentScreenshotPublicId?: string;
};

export type SubmitRegistrationResponse = {
  id: string;
  status: string;
  paymentState?: PaymentState;
  waitlisted?: boolean;
  waitlistPosition?: number | null;
  accessToken: string;
};

export type CheckDuplicateParams = {
  clubSlug: string;
  eventSlug: string;
  studentEmail: string;
};

export type CheckDuplicateResult = {
  exists: boolean;
  status?: string;
  regNo?: string | null;
};

export type LookupParams = {
  studentEmail: string;
  clubSlug?: string;
  accessToken?: string;
};

export type LookupResult = {
  id: string;
  regNo: string | null;
  status: WorkflowStatus;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  createdAt: string;
  rejectionReason?: string;
  correctionNote?: string;
  lastCorrectionRequestedAt?: string;
  resubmittedAt?: string;
  history?: HistoryItem[];
  event: {
    name: string;
    slug: string;
    date?: string;
    venue?: string;
    fee?: number;
    description?: string;
  };
  club: {
    name: string;
    slug: string;
    email: string;
  };
};

/**
 * Duplicate and Suspicious Registration Types
 */
export type SuspicionSignalType =
  | "SAME_EMAIL_SAME_EVENT"
  | "SAME_PHONE_SAME_EVENT"
  | "REUSED_TRANSACTION_ID"
  | "REUSED_PAYMENT_PROOF"
  | "SIMILAR_NAME_MATCHING_CONTACT"
  | "HIGH_FREQUENCY_SUBMISSION"
  | "OTHER";

export type SuspicionSignal = {
  signal: SuspicionSignalType;
  reason: string;
  matchingRegistrationId?: string | null;
  matchingField?: string | null;
  detectedAt: string;
  confidence: "low" | "medium" | "high";
};

export type SuspicionResolution = {
  status: "pending" | "confirmed_duplicate" | "marked_legitimate" | "linked" | "ignored";
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  notes?: string | null;
  linkedRegistrationId?: string | null;
};

export type SuspicionFlags = {
  isSuspicious: boolean;
  signals: SuspicionSignal[];
  resolution: SuspicionResolution;
};

export type ResolveDuplicateParams = {
  action: "confirm_duplicate" | "mark_legitimate" | "link" | "ignore";
  notes?: string;
  linkedRegistrationId?: string;
};

export type ResolveDuplicateResponse = {
  ok: boolean;
  message: string;
  data: {
    id: string;
    status: WorkflowStatus;
    suspicionFlags: SuspicionFlags;
    history: HistoryItem[];
  };
};

/**
 * Review Queue Domain Types
 */
export type PendingRegistration = {
  _id: string;
  status?: WorkflowStatus;
  paymentState?: PaymentState;
  paymentId?: string | null;
  paidAt?: string | null;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  utr?: string;
  referralCode: string | null;
  paymentScreenshot: string;
  correctionNote?: string | null;
  lastCorrectionRequestedAt?: string | null;
  resubmittedAt?: string | null;
  suspicionFlags?: SuspicionFlags;
  history?: HistoryItem[];
  createdAt: string;
  event: {
    name: string;
    slug: string;
    venue?: string;
    fee?: number;
    date?: string;
    description?: string;
    capacity?: number | null;
    approvedCount?: number;
    waitlistedCount?: number;
  };
};

export type PendingQueueFilters = {
  event?: string;
  college?: string;
  status?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
};

export type BulkReviewResponse = {
  ok: boolean;
  processed: number;
  failed: number;
  errors?: any[];
};

/**
 * Statistics & Leaderboard Domain Types
 */
export type EventStat = {
  eventId: string;
  name: string;
  slug: string;
  capacity: number | null;
  approvedCount?: number;
  remainingCapacity?: number | null;
  waitlistedCount?: number;
  waitlistEnabled?: boolean;
  isFull?: boolean;
  count: number;
  checkedInCount?: number;
  attendanceRate?: number;
};

export type LeaderboardEntry = {
  name: string;
  code: string;
  count: number;
};

/**
 * PR Member Domain Types
 */
export type PRMemberReferral = {
  id: string;
  regNo: string | null;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  utr?: string;
  status: WorkflowStatus;
  rejectionReason?: string;
  correctionNote?: string;
  event?: { name: string; slug: string; fee?: number };
  createdAt: string;
};

export type PRMemberStats = {
  code: string;
  clubSlug?: string | null;
  clubName?: string | null;
  totalApproved: number;
  totalPending: number;
  totalRejected: number;
  totalRevenue: number;
  referrals: PRMemberReferral[];
};

/**
 * Club Domain Types
 */
export type PublicClub = {
  name: string;
  slug: string;
};

/**
 * Entry Pass & Check-In Domain Types
 */
export type AttendanceStatus = "present" | "absent" | "not_marked";

export type EntryPassData = {
  ok: boolean;
  token: string;
  qrCodeDataUrl: string;
  pass: {
    id: string;
    regNo: string;
    studentName: string;
    studentEmail: string;
    college?: string;
    amount?: number;
    status: WorkflowStatus;
    attendanceStatus: AttendanceStatus;
    checkedInAt?: string | null;
    checkedInBy?: string | null;
    event: {
      id: string;
      name: string;
      slug: string;
      date?: string | null;
      venue?: string;
    };
    club: {
      id: string;
      name: string;
      slug: string;
    };
  };
};

export type CheckInVerificationResult = {
  eligible: boolean;
  alreadyCheckedIn?: boolean;
  reason?: string;
  message: string;
  data: {
    id: string;
    regNo: string;
    studentName: string;
    studentEmail: string;
    studentPhone?: string;
    college?: string;
    amount?: number;
    status: WorkflowStatus;
    attendanceStatus: AttendanceStatus;
    checkedInAt?: string | null;
    checkedInBy?: string | null;
    checkInSource?: string | null;
    event: {
      id: string;
      name: string;
      slug: string;
      date?: string | null;
      venue?: string;
    };
    club: {
      id: string;
      name: string;
      slug: string;
    };
  };
};

export type CheckInConfirmationResult = {
  ok: boolean;
  message: string;
  data: CheckInVerificationResult["data"];
};

export type AttendeeLookupItem = {
  id: string;
  regNo: string;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  status: WorkflowStatus;
  attendanceStatus: AttendanceStatus;
  checkedInAt?: string | null;
  checkedInBy?: string | null;
  event: {
    _id?: string;
    name?: string;
    slug?: string;
    venue?: string;
  };
  club?: {
    _id?: string;
    name?: string;
    slug?: string;
  };
};

/**
 * Payment & Reconciliation Domain Types
 */
export type PublicPaymentConfig = {
  ok: boolean;
  provider: string;
  mode: string;
  configured: boolean;
  currency: string;
  keyId: string | null;
  manualFallbackEnabled: boolean;
};

export type CreatePaymentOrderResponse = {
  ok: boolean;
  reused: boolean;
  paymentId: string;
  registrationId: string;
  provider: string;
  keyId: string;
  mode: string;
  orderId: string;
  amountMinor: number;
  amountMajor: number;
  currency: string;
  receipt: string;
  status: PaymentStatus;
  paymentState: PaymentState;
  checkout: {
    name: string;
    description: string;
    order_id: string;
    amount: number;
    currency: string;
    prefill: {
      name: string;
      email: string;
      contact: string;
    };
    notes: {
      registrationId: string;
      eventId: string;
      clubId: string;
    };
  };
};

export type ConfirmPaymentAttemptParams = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export type ConfirmPaymentAttemptResponse = {
  ok: boolean;
  verificationPending: boolean;
  message: string;
  paymentState: PaymentState;
  paymentStatus: PaymentStatus;
  registrationStatus: WorkflowStatus;
  paymentId: string;
};

export type RegistrationPaymentStatusResponse = {
  ok: boolean;
  registrationId: string;
  regNo: string | null;
  registrationStatus: WorkflowStatus;
  paymentState: PaymentState;
  paidAt: string | null;
  amountMajor: number;
  amountMinor: number;
  currency: string;
  verificationPending: boolean;
  payment: {
    id: string;
    provider: string;
    status: PaymentStatus;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    providerStatus: string | null;
    amountMinor: number;
    amountReceivedMinor: number | null;
    currency: string;
    attemptNumber: number;
    failureCode: string | null;
    failureMessageSafe: string | null;
    reconciliationReasonSafe: string | null;
    capturedAt: string | null;
    refundedAt: string | null;
    refundAmountMinor: number;
    lastProviderSyncAt: string | null;
  } | null;
};

export type ReconciliationQueueItem = {
  id: string;
  registrationId: string | null;
  regNo: string | null;
  participantName: string;
  participantIdentifier: string;
  registrationStatus: WorkflowStatus | null;
  registrationPaymentState: PaymentState | null;
  event: { id: string; name: string; slug: string; fee?: number } | null;
  club: { id: string; name: string; slug: string } | null;
  provider: string;
  expectedAmountMinor: number;
  expectedAmountMajor: number;
  receivedAmountMinor: number | null;
  receivedAmountMajor: number | null;
  currency: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  internalStatus: PaymentStatus;
  providerStatus: string | null;
  lastWebhookEvent: {
    providerEventId: string;
    eventType?: string;
    status?: string;
    attempts?: number;
    receivedAt?: string;
  } | null;
  attemptNumber: number;
  attempts: number;
  lastReconciliationAt: string | null;
  mismatchReason: string | null;
  refundAmountMinor: number;
  refundIds: string[];
  disputeId: string | null;
  updatedAt: string;
  createdAt: string;
};

export type ReconciliationQueueResponse = PaginatedResponse<ReconciliationQueueItem> & {
  ok: boolean;
};

/**
 * Audit Log Domain Types
 */
export type AuditWorkflowAction =
  | "submitted"
  | "waitlisted"
  | "waitlist_promoted"
  | "requested_correction"
  | "resubmitted"
  | "approved"
  | "rejected"
  | "cancelled"
  | "duplicate_flag_resolved"
  | "check_in"
  | "check_in_override";

export type AuditPaymentAction =
  | "payment_order_created"
  | "payment_authorized"
  | "payment_captured"
  | "payment_failed"
  | "payment_refunded"
  | "payment_partially_refunded"
  | "payment_disputed"
  | "payment_reconciliation_required";

export type AuditEventAction = AuditWorkflowAction | AuditPaymentAction | string;

export type AuditEventSummary = {
  _id?: string;
  name: string;
  slug?: string;
  venue?: string;
  fee?: number;
  date?: string | null;
};

export type AuditEventItem = {
  auditEventId: string;
  _id: string;
  registrationId: string;
  regNo: string | null;
  studentName: string;
  studentEmail?: string;
  studentPhone?: string;
  college?: string;
  amount?: number;
  utr?: string;
  referralCode?: string | null;
  paymentScreenshot?: string;
  paymentState?: PaymentState;
  event: AuditEventSummary | null;
  action: AuditEventAction;
  rawAction?: string;
  registrationStatus: WorkflowStatus;
  status: WorkflowStatus;
  entryStatus?: WorkflowStatus;
  actor: string | null;
  performedBy: string | null;
  reviewedBy: string | null;
  note: string | null;
  changes?: Record<string, unknown> | null;
  timestamp: string | null;
  rejectionReason: string | null;
  correctionNote?: string | null;
  attendanceStatus?: "present" | "absent" | "not_marked";
  checkedInAt?: string | null;
  checkedInBy?: string | null;
  checkInSource?: "qr_scan" | "manual" | "override" | null;
  history?: HistoryItem[];
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type AuditLogResponse = {
  items: AuditEventItem[];
  pagination: PaginatedResponse<AuditEventItem>["pagination"] | null;
};

/**
 * Durable Notification Outbox Types
 */
export type NotificationOutboxStatus =
  | "pending"
  | "processing"
  | "sent"
  | "failed"
  | "dead_letter";

export type NotificationOutboxCounts = {
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  dead_letter: number;
};

export type NotificationOutboxAuditEntry = {
  action: string;
  fromStatus: string | null;
  toStatus: string;
  performedBy: string | null;
  note: string | null;
  timestamp: string | null;
};

export type NotificationOutboxItem = {
  id: string;
  entityType: string;
  entityId: string;
  eventType: string;
  recipientMasked: string[];
  recipientCount: number;
  status: NotificationOutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastErrorSafe: string | null;
  providerName: string | null;
  providerMessageId: string | null;
  sentAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  auditHistory: NotificationOutboxAuditEntry[];
};

export type NotificationOutboxOverviewResponse = {
  ok: boolean;
  counts: NotificationOutboxCounts;
  worker: {
    workerId: string;
    driver: string;
    enabled: boolean;
    polling: boolean;
    shuttingDown: boolean;
    activeJobs: number;
    pollIntervalMs: number;
    batchSize: number;
    leaseMs: number;
    maxAttempts: number;
  };
  items: NotificationOutboxItem[];
  pagination: PaginatedResponse<NotificationOutboxItem>["pagination"];
};
