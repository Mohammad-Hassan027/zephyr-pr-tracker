import { apiFetch } from "./client";
import type {
  NotificationOutboxItem,
  NotificationOutboxOverviewResponse,
} from "./types";

export async function getAdminNotificationOutbox(params?: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<NotificationOutboxOverviewResponse> {
  return apiFetch<NotificationOutboxOverviewResponse>(
    "/api/admin/notifications/outbox",
    {
      method: "GET",
      params: params || {},
      cache: "no-store",
    },
  );
}

export async function retryAdminNotificationOutboxItem(
  id: string,
  reason?: string,
): Promise<{ ok: boolean; message: string; item: NotificationOutboxItem }> {
  return apiFetch<{ ok: boolean; message: string; item: NotificationOutboxItem }>(
    `/api/admin/notifications/outbox/${encodeURIComponent(id)}/retry`,
    {
      method: "POST",
      body: reason ? { reason } : {},
    },
  );
}
