import { NextRequest, NextResponse } from "next/server";
import { backendUrl } from "@/lib/server-auth";

const PARTICIPANT_SESSION_COOKIE = "zephyr_participant_session";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const regToken =
    request.headers.get("x-registration-token") ||
    request.headers.get("x-registration-access-token");
  const sessionCookie = request.cookies.get(PARTICIPANT_SESSION_COOKIE)?.value;
  const authHeader = request.headers.get("authorization");
  const rawBody = await request.text().catch(() => "");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (regToken) headers["x-registration-token"] = regToken;
  if (sessionCookie) headers["x-participant-session"] = sessionCookie;
  if (authHeader) headers.Authorization = authHeader;

  try {
    const backendRes = await fetch(
      backendUrl(`/registrations/${encodeURIComponent(id)}/token/rotate`),
      {
        method: "POST",
        headers,
        body: rawBody || "{}",
        cache: "no-store",
      },
    );

    const data = await backendRes.json().catch(() => ({}));
    if (!backendRes.ok) {
      return NextResponse.json(
        { error: data?.error || "Registration not found" },
        { status: backendRes.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    const response = NextResponse.json(
      {
        ok: true,
        registrationId: data.registrationId || id,
        accessToken: data.accessToken,
        tokenVersion: data.tokenVersion,
        expiresAt: data.expiresAt,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );

    if (data.sessionToken && !authHeader) {
      response.cookies.set(PARTICIPANT_SESSION_COOKIE, String(data.sessionToken), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: Number(data.expiresInSeconds) || 7200,
        path: "/",
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      { error: "Failed to rotate registration token" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
