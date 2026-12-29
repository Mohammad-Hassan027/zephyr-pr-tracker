import { NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  getSessionToken,
  proxyBackendRequest,
} from "@/lib/server-auth";

const PLATFORM_SESSION_COOKIE = "platform_admin_session";

export async function POST(req: NextRequest) {
  const token =
    (await getSessionToken(PLATFORM_SESSION_COOKIE)) ||
    (await getSessionToken(ADMIN_SESSION_COOKIE));
  const body = await req.text();

  return proxyBackendRequest("/media/sign", token, {
    method: "POST",
    headers: {
      "Content-Type": req.headers.get("content-type") || "application/json",
    },
    body,
  });
}
