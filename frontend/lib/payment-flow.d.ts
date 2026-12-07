export type CheckoutMode = "free" | "waitlist" | "razorpay" | "manual" | "unavailable";

export type PaymentUiPhase =
  | "idle"
  | "creating_order"
  | "checkout_open"
  | "verifying_callback"
  | "pending_webhook"
  | "paid"
  | "failed"
  | "cancelled"
  | "timeout";

export type PaymentUiState = {
  phase: PaymentUiPhase;
  registrationId: string | null;
  accessToken: string | null;
  paymentId: string | null;
  orderId: string | null;
  amountMinor: number;
  currency: string;
  message: string;
  error: string;
  canRetry: boolean;
};

export function sanitizeClientPaymentError(err: unknown, fallback?: string): string;

export function getCheckoutMode(params: {
  eventFee?: number;
  isWaitlist?: boolean;
  gatewayConfig?: {
    provider?: string;
    configured?: boolean;
    keyId?: string | null;
    manualFallbackEnabled?: boolean;
  } | null;
  preferredMode?: "razorpay" | "manual";
}): CheckoutMode;

export function createInitialPaymentUiState(): PaymentUiState;

export function reducePaymentUiState(
  state: PaymentUiState,
  action: {
    type: string;
    registrationId?: string | null;
    accessToken?: string | null;
    paymentId?: string | null;
    orderId?: string | null;
    amountMinor?: number;
    currency?: string;
    error?: unknown;
  },
): PaymentUiState;

export function getPaymentStateDisplay(
  paymentState?: string | null,
  options?: { isFree?: boolean },
): {
  label: string;
  badgeClass: string;
  summary: string;
};
