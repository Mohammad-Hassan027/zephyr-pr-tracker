import { NextRequest } from "next/server";
import { backendUrl } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

const PARTICIPANT_SESSION_COOKIE = "zephyr_participant_session";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const sessionToken =
    request.cookies.get(PARTICIPANT_SESSION_COOKIE)?.value ||
    request.headers.get("x-participant-session") ||
    "";
  const regToken =
    request.headers.get("x-registration-token") ||
    request.headers.get("x-registration-access-token") ||
    "";
  const streamToken =
    request.headers.get("x-stream-token") ||
    request.nextUrl.searchParams.get("streamToken") ||
    "";

  try {
    const targetUrl = backendUrl(`/registrations/${encodeURIComponent(id)}/stream`);
    const backendRes = await fetch(targetUrl, {
      headers: {
        Accept: "text/event-stream",
        ...(sessionToken ? { "x-participant-session": sessionToken } : {}),
        ...(regToken ? { "x-registration-token": regToken } : {}),
        ...(streamToken ? { "x-stream-token": streamToken } : {}),
      },
      cache: "no-store",
    });

    if (!backendRes.ok) {
      const contentType =
        backendRes.headers.get("content-type") || "application/json";
      return new Response(backendRes.body, {
        status: backendRes.status,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response(backendRes.body, {
      status: backendRes.status,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err: any) {
    return new Response(
      `event: error\ndata: ${JSON.stringify({ error: err.message || "Failed to establish event stream" })}\n\n`,
      {
        status: 500,
        headers: { "Content-Type": "text/event-stream" },
      },
    );
  }
}
