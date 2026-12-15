import { NextRequest, NextResponse } from "next/server";
import { backendUrl } from "@/lib/server-auth";

const PARTICIPANT_SESSION_COOKIE = "zephyr_participant_session";

function sessionCookieConfig(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: maxAgeSeconds,
    path: "/",
  };
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const headerToken =
    request.headers.get("x-registration-token") ||
    request.headers.get("x-registration-access-token");
  const cookieSession = request.cookies.get(PARTICIPANT_SESSION_COOKIE)?.value;

  let bodyToken = "";
  try {
    const body = await request.json().catch(() => null);
    if (body && typeof body.accessToken === "string") {
      bodyToken = body.accessToken.trim();
    }
  } catch {
    bodyToken = "";
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (headerToken) headers["x-registration-token"] = headerToken;
  if (cookieSession) headers["x-participant-session"] = cookieSession;

  try {
    const backendRes = await fetch(
      backendUrl(`/registrations/${encodeURIComponent(id)}/session`),
      {
        method: "POST",
        headers,
        body: JSON.stringify(bodyToken ? { accessToken: bodyToken } : {}),
        cache: "no-store",
      },
    );

    const data = await backendRes.json().catch(() => ({}));
    if (!backendRes.ok || !data?.sessionToken) {
      return NextResponse.json(
        { error: data?.error || "Registration not found" },
        { status: backendRes.status || 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const response = NextResponse.json(
      {
        ok: true,
        registrationId: data.registrationId || id,
        expiresAt: data.expiresAt,
        expiresInSeconds: data.expiresInSeconds,
        tokenVersion: data.tokenVersion,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );

    response.cookies.set(
      PARTICIPANT_SESSION_COOKIE,
      String(data.sessionToken),
      sessionCookieConfig(Number(data.expiresInSeconds) || 7200),
    );
    return response;
  } catch {
    return NextResponse.json(
      { error: "Failed to exchange registration session" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    await fetch(
      backendUrl(`/registrations/${encodeURIComponent(id)}/session/logout`),
      { method: "POST", cache: "no-store" },
    ).catch(() => null);
  } catch {
    // Ignore backend failure when clearing cookie locally
  }

  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(PARTICIPANT_SESSION_COOKIE, "", sessionCookieConfig(0));
  return response;
}
