import { apiFetch } from "./client";
import { resolveRegistrationToken } from "../registration-token";
import type {
  ConfirmPaymentAttemptParams,
  ConfirmPaymentAttemptResponse,
  CreatePaymentOrderResponse,
  PublicPaymentConfig,
  ReconciliationQueueResponse,
  RegistrationPaymentStatusResponse,
} from "./types";

export async function getPublicPaymentConfig(): Promise<PublicPaymentConfig> {
  return apiFetch<PublicPaymentConfig>("/payments/config", {
    method: "GET",
    cache: "no-store",
  });
}

export async function createPaymentOrder(
  registrationId: string,
  accessToken?: string,
): Promise<CreatePaymentOrderResponse> {
  const token = accessToken || resolveRegistrationToken(registrationId);
  const headers: Record<string, string> = {};
  if (token) headers["x-registration-token"] = token;

  return apiFetch<CreatePaymentOrderResponse>(
    `/registrations/${encodeURIComponent(registrationId)}/payment/order`,
    {
      method: "POST",
      headers,
      body: {},
    },
  );
}

export async function confirmPaymentAttempt(
  registrationId: string,
  payload: ConfirmPaymentAttemptParams,
  accessToken?: string,
): Promise<ConfirmPaymentAttemptResponse> {
  const token = accessToken || resolveRegistrationToken(registrationId);
  const headers: Record<string, string> = {};
  if (token) headers["x-registration-token"] = token;

  return apiFetch<ConfirmPaymentAttemptResponse>(
    `/registrations/${encodeURIComponent(registrationId)}/payment/confirm-attempt`,
    {
      method: "POST",
      headers,
      body: payload,
    },
  );
}

export async function getRegistrationPaymentStatus(
  registrationId: string,
  accessToken?: string,
): Promise<RegistrationPaymentStatusResponse> {
  const token = accessToken || resolveRegistrationToken(registrationId);
  const headers: Record<string, string> = {};
  if (token) headers["x-registration-token"] = token;

  return apiFetch<RegistrationPaymentStatusResponse>(
    `/registrations/${encodeURIComponent(registrationId)}/payment/status`,
    {
      method: "GET",
      headers,
      cache: "no-store",
      params: token ? { token } : undefined,
    },
  );
}

export async function getAdminReconciliationQueue(params?: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<ReconciliationQueueResponse> {
  return apiFetch<ReconciliationQueueResponse>(
    "/api/admin/payments/reconciliation-queue",
    {
      method: "GET",
      params: params || {},
      cache: "no-store",
    },
  );
}

export async function reconcileAdminPayment(
  paymentId: string,
  reason: string,
): Promise<{ ok: boolean; outcome: string; reason?: string | null }> {
  return apiFetch<{ ok: boolean; outcome: string; reason?: string | null }>(
    `/api/admin/payments/${encodeURIComponent(paymentId)}/reconcile`,
    {
      method: "POST",
      body: { reason },
    },
  );
}

export async function refundAdminPayment(
  paymentId: string,
  reason: string,
  amountMinor?: number,
): Promise<{ ok: boolean; message: string; refundId: string }> {
  return apiFetch<{ ok: boolean; message: string; refundId: string }>(
    `/api/admin/payments/${encodeURIComponent(paymentId)}/refund`,
    {
      method: "POST",
      body: amountMinor ? { reason, amountMinor } : { reason },
    },
  );
}
