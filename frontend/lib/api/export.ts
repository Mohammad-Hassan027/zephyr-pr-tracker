export type ExportType =
  | "all"
  | "approved"
  | "pending"
  | "rejected"
  | "needs_correction"
  | "attendance"
  | "referral_performance"
  | "payment_reconciliation"
  | "audit";

export type ExportParams = {
  type?: ExportType;
  event?: string;
  status?: string;
  action?: string;
  reviewer?: string;
  search?: string;
  from?: string;
  to?: string;
  code?: string;
  attendanceStatus?: string;
  college?: string;
  dateField?: "createdAt" | "reviewedAt" | "updatedAt";
};

function parseFilenameFromHeaders(res: Response, fallback: string): string {
  const disposition = res.headers.get("content-disposition");
  if (disposition && disposition.includes("filename=")) {
    const match = disposition.match(/filename="?([^";]+)"?/);
    if (match?.[1]) {
      return match[1];
    }
  }
  return fallback;
}

async function fetchAndSaveCsv(endpoint: string, fallbackFilename: string): Promise<{ filename: string }> {
  const res = await fetch(endpoint, {
    method: "GET",
    headers: { Accept: "text/csv" },
    cache: "no-store",
  });

  if (!res.ok) {
    let errorMsg = "Export request failed";
    try {
      const errJson = await res.json();
      if (errJson.error) errorMsg = errJson.error;
    } catch {
      // fallback
    }
    throw new Error(errorMsg);
  }

  const filename = parseFilenameFromHeaders(res, fallbackFilename);
  const blob = await res.blob();
  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(blobUrl);

  return { filename };
}

/**
 * Initiates streaming CSV export download and saves file to user's device.
 */
export async function downloadExport(
  params: ExportParams = {},
  portal: "admin" | "pr" = "admin",
): Promise<{ filename: string }> {
  const query = new URLSearchParams();
  if (params.type) query.set("type", params.type);
  if (params.event && params.event !== "all") query.set("event", params.event);
  if (params.status && params.status !== "all") query.set("status", params.status);
  if (params.action && params.action !== "all") query.set("action", params.action);
  if (params.reviewer) query.set("reviewer", params.reviewer);
  if (params.search) query.set("search", params.search);
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (params.code) query.set("code", params.code);
  if (params.attendanceStatus && params.attendanceStatus !== "all") {
    query.set("attendanceStatus", params.attendanceStatus);
  }
  if (params.college) query.set("college", params.college);
  if (params.dateField) query.set("dateField", params.dateField);

  const endpoint =
    params.type === "audit" && portal === "admin"
      ? `/api/admin/registrations/audit/export?${query.toString()}`
      : portal === "pr"
        ? `/api/pr/registrations/export?${query.toString()}`
        : `/api/admin/registrations/export?${query.toString()}`;

  const fallbackFilename = `zephyr-export-${params.type || "all"}-${new Date().toISOString().split("T")[0]}.csv`;
  return fetchAndSaveCsv(endpoint, fallbackFilename);
}
