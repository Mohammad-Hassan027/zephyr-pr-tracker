export type AuditActionBadgeConfig = {
  action: string;
  label: string;
  badgeClass: string;
  group: string;
};

export type AuditChangeRow = {
  field: string;
  label: string;
  from: string;
  to: string;
  hasDiff: boolean;
};

export function getAuditActionBadgeConfig(rawAction?: string | null): AuditActionBadgeConfig;

export function getAuditActionFilterOptions(): Array<{
  value: string;
  label: string;
  group: string;
}>;

export function extractAuditChangeRows(
  changes?: Record<string, unknown> | null,
): AuditChangeRow[];

export function buildAuditQueryParams(filters?: {
  page?: number;
  limit?: number;
  action?: string;
  event?: string;
  status?: string;
  reviewer?: string;
  search?: string;
  from?: string;
  to?: string;
}): URLSearchParams;
