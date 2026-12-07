import type { RegistrationStatus } from "./api/types";

export type ProgressStep = {
  key: string;
  label: string;
  state: "done" | "current" | "upcoming" | "warning" | "error";
};

export type ConfirmationFlowViewModel = {
  registrationId: string;
  accessToken: string;
  justSubmitted: boolean;
  paymentStatus: {
    label: string;
    badgeClass: string;
    summary: string;
  };
  steps: ProgressStep[];
  whatHappensNext: string[];
  qrPassState: "ready" | "locked_pending" | "locked_waitlist" | "unavailable";
};

export function escapeHtml(value: unknown): string;

export function getConfirmationFlowViewModel(
  data: RegistrationStatus,
  options?: {
    accessToken?: string | null;
    justSubmitted?: boolean;
  },
): ConfirmationFlowViewModel;

export function buildConfirmationReceiptHtml(
  data: RegistrationStatus,
  options?: {
    accessToken?: string | null;
    qrCodeDataUrl?: string | null;
  },
): string;
