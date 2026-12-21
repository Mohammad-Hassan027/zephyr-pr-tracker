import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  PR_CODE_COOKIE,
  PR_SESSION_COOKIE,
  backendUrl,
} from "@/lib/server-auth";

const PLATFORM_SESSION_COOKIE = "platform_admin_session";

async function revokeBackendSession(path: string, token?: string) {
  if (!token) return;
  try {
    await fetch(backendUrl(path), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    // Best-effort revocation: cookies are cleared below regardless.
  }
}

export async function POST(req: NextRequest) {
  const adminToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const prToken = req.cookies.get(PR_SESSION_COOKIE)?.value;

  // Bump server-side token versions so copied bearer tokens stop working.
  // Platform-admin tokens are stateless and can only be cleared client-side.
  await Promise.all([
    revokeBackendSession("/clubs/logout", adminToken),
    revokeBackendSession("/members/logout", prToken),
  ]);

  const res = NextResponse.json({ ok: true });

  const deleteCookieOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    path: "/",
  };

  res.cookies.set(ADMIN_SESSION_COOKIE, "", deleteCookieOptions);
  res.cookies.set(PR_SESSION_COOKIE, "", deleteCookieOptions);
  res.cookies.set(PR_CODE_COOKIE, "", deleteCookieOptions);
  res.cookies.set(PLATFORM_SESSION_COOKIE, "", deleteCookieOptions);

  return res;
}
