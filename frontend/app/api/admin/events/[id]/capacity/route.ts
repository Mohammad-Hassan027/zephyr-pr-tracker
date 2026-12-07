import { NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  getSessionToken,
  proxyBackendRequest,
} from "@/lib/server-auth";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const token = await getSessionToken(ADMIN_SESSION_COOKIE);
  return proxyBackendRequest(
    `/events/${encodeURIComponent(id)}/capacity-history`,
    token,
  );
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const token = await getSessionToken(ADMIN_SESSION_COOKIE);
  const body = await req.text();

  return proxyBackendRequest(`/events/${encodeURIComponent(id)}/capacity`, token, {
    method: "PATCH",
    headers: { "Content-Type": req.headers.get("content-type") || "application/json" },
    body,
    revalidateCatalog: true,
  });
}
