import { apiFetch } from "./client";
import { resolveRegistrationToken } from "../registration-token";
import type {
  CheckDuplicateParams,
  CheckDuplicateResult,
  LookupParams,
  LookupResult,
  RegistrationStatus,
  SubmitRegistrationForm,
  SubmitRegistrationResponse,
} from "./types";

export type {
  CheckDuplicateParams,
  CheckDuplicateResult,
  LookupParams,
  LookupResult,
  RegistrationStatus,
  SubmitRegistrationForm,
  SubmitRegistrationResponse,
};

export async function submitRegistration(
  form: SubmitRegistrationForm,
): Promise<SubmitRegistrationResponse> {
  return apiFetch<SubmitRegistrationResponse>("/registrations", {
    method: "POST",
    body: form,
  });
}

export async function getRegistrationStatus(
  id: string,
  accessToken?: string,
): Promise<RegistrationStatus> {
  try {
    const token = accessToken || resolveRegistrationToken(id);
    const headers: Record<string, string> = {};
    if (token) {
      headers["x-registration-token"] = token;
    }
    return await apiFetch<RegistrationStatus>(`/registrations/${id}`, {
      cache: "no-store",
      credentials: "include",
      headers,
    });
  } catch {
    throw new Error("Registration not found");
  }
}

export async function exchangeRegistrationSession(
  id: string,
  accessToken?: string,
): Promise<{
  ok: boolean;
  registrationId: string;
  expiresAt: string;
  expiresInSeconds: number;
  tokenVersion?: number;
}> {
  const token = accessToken || resolveRegistrationToken(id);
  const headers: Record<string, string> = {};
  if (token) {
    headers["x-registration-token"] = token;
  }
  return apiFetch<{
    ok: boolean;
    registrationId: string;
    expiresAt: string;
    expiresInSeconds: number;
    tokenVersion?: number;
  }>(`/api/registrations/${encodeURIComponent(id)}/session`, {
    method: "POST",
    cache: "no-store",
    credentials: "include",
    headers,
    body: {},
  });
}

export async function rotateRegistrationAccessToken(
  id: string,
  accessToken?: string,
  reason?: string,
): Promise<{
  ok: boolean;
  registrationId: string;
  accessToken: string;
  tokenVersion: number;
  expiresAt: string;
}> {
  const token = accessToken || resolveRegistrationToken(id);
  const headers: Record<string, string> = {};
  if (token) {
    headers["x-registration-token"] = token;
  }
  return apiFetch<{
    ok: boolean;
    registrationId: string;
    accessToken: string;
    tokenVersion: number;
    expiresAt: string;
  }>(`/api/registrations/${encodeURIComponent(id)}/token/rotate`, {
    method: "POST",
    cache: "no-store",
    credentials: "include",
    headers,
    body: reason ? { reason } : {},
  });
}

export async function revokeRegistrationAccessToken(
  id: string,
  accessToken?: string,
  reason?: string,
): Promise<{
  ok: boolean;
  revoked: boolean;
  registrationId: string;
  tokenVersion: number;
}> {
  const token = accessToken || resolveRegistrationToken(id);
  const headers: Record<string, string> = {};
  if (token) {
    headers["x-registration-token"] = token;
  }
  return apiFetch<{
    ok: boolean;
    revoked: boolean;
    registrationId: string;
    tokenVersion: number;
  }>(`/api/registrations/${encodeURIComponent(id)}/token/revoke`, {
    method: "POST",
    cache: "no-store",
    credentials: "include",
    headers,
    body: reason ? { reason } : {},
  });
}

export async function checkDuplicateRegistration(
  params: CheckDuplicateParams,
): Promise<CheckDuplicateResult> {
  return apiFetch<CheckDuplicateResult>("/registrations/check-duplicate", {
    method: "POST",
    body: params,
  });
}

export async function lookupRegistrations(
  params: LookupParams,
): Promise<{ registrations: LookupResult[] }> {
  const headers: Record<string, string> = {};
  if (params.accessToken) {
    headers["x-registration-token"] = params.accessToken;
  }
  return apiFetch<{ registrations: LookupResult[] }>("/registrations/lookup", {
    method: "POST",
    body: {
      studentEmail: params.studentEmail,
      clubSlug: params.clubSlug,
    },
    headers,
  });
}

export async function resolveDuplicate(
  id: string,
  params: import("./types").ResolveDuplicateParams,
): Promise<import("./types").ResolveDuplicateResponse> {
  return apiFetch<import("./types").ResolveDuplicateResponse>(
    `/api/registrations/${encodeURIComponent(id)}/resolve-duplicate`,
    {
      method: "PATCH",
      body: params,
    },
  );
}

export async function cancelRegistrationByParticipant(
  id: string,
  reason?: string,
  accessToken?: string,
): Promise<{
  ok: boolean;
  message: string;
  status: string;
  data: RegistrationStatus;
  promotedCount?: number;
}> {
  const token = accessToken || resolveRegistrationToken(id);
  const headers: Record<string, string> = {};
  if (token) {
    headers["x-registration-token"] = token;
  }
  return apiFetch<{
    ok: boolean;
    message: string;
    status: string;
    data: RegistrationStatus;
    promotedCount?: number;
  }>(`/registrations/${id}/cancel`, {
    method: "POST",
    body: { reason },
    headers,
    credentials: "include",
  });
}
