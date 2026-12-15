import { NextRequest, NextResponse } from "next/server";
import { backendUrl } from "@/lib/server-auth";

const PARTICIPANT_SESSION_COOKIE = "zephyr_participant_session";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const accessToken =
    request.headers.get("x-registration-token") ||
    request.headers.get("x-registration-access-token");
  const sessionToken =
    request.cookies.get(PARTICIPANT_SESSION_COOKIE)?.value ||
    request.headers.get("x-participant-session");

  const headers: Record<string, string> = {};
  if (accessToken) {
    headers["x-registration-token"] = accessToken;
  }
  if (sessionToken) {
    headers["x-participant-session"] = sessionToken;
  }

  try {
    const backendRes = await fetch(
      backendUrl(`/registrations/${encodeURIComponent(id)}/entry-pass`),
      {
        method: "GET",
        headers,
        cache: "no-store",
      },
    );

    const data = await backendRes.json().catch(() => ({}));
    return NextResponse.json(data, {
      status: backendRes.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to retrieve entry pass" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
