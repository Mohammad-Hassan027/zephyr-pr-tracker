import { NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  getSessionToken,
  proxyBackendRequest,
} from "@/lib/server-auth";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.text();
  return proxyBackendRequest(
    `/admin/payments/${encodeURIComponent(id)}/reconcile`,
    await getSessionToken(ADMIN_SESSION_COOKIE),
    {
      method: "POST",
      headers: {
        "Content-Type": req.headers.get("content-type") || "application/json",
      },
      body: body || "{}",
    },
  );
}
