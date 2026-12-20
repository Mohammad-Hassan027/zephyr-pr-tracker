import { NextRequest, NextResponse } from "next/server";
import {
  backendUrl,
  getSessionToken,
  unauthorized,
} from "@/lib/server-auth";
import { revalidatePublicCatalog } from "@/lib/cache-revalidation";

const PLATFORM_SESSION_COOKIE = "platform_admin_session";

export async function POST(req: NextRequest) {
  const token = await getSessionToken(PLATFORM_SESSION_COOKIE);
  if (!token) return unauthorized("Platform admin authentication required");

  try {
    const body = await req.text();
    const res = await fetch(backendUrl("/site-config/publish"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body,
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.error || "Failed to publish site configuration" },
        { status: res.status },
      );
    }
    revalidatePublicCatalog();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: "Backend service unavailable" },
      { status: 502 },
    );
  }
}
