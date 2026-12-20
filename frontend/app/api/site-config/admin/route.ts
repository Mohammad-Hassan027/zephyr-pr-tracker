import { NextRequest, NextResponse } from "next/server";
import {
  backendUrl,
  getSessionToken,
  unauthorized,
} from "@/lib/server-auth";
import { DEFAULT_ZEPHYR_2027_CONFIG, mergeSiteConfig } from "@/lib/site-content";
import { revalidatePublicCatalog } from "@/lib/cache-revalidation";

export const dynamic = "force-dynamic";

const PLATFORM_SESSION_COOKIE = "platform_admin_session";

async function getPlatformAdminToken() {
  return getSessionToken(PLATFORM_SESSION_COOKIE);
}

export async function GET() {
  const token = await getPlatformAdminToken();
  if (!token) return unauthorized("Platform admin authentication required");

  try {
    const res = await fetch(backendUrl("/site-config/admin"), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.error || "Failed to load site configuration" },
        { status: res.status },
      );
    }
    return NextResponse.json({
      ok: true,
      published: mergeSiteConfig(data?.published),
      draft: mergeSiteConfig(data?.draft || data?.published),
      hasCustomPublished: Boolean(data?.published),
      hasCustomDraft: Boolean(data?.draft),
      publishedAt: data?.publishedAt || null,
      publishedBy: data?.publishedBy || null,
      updatedBy: data?.updatedBy || null,
      updatedAt: data?.updatedAt || null,
      auditLog: data?.auditLog || [],
      defaults: DEFAULT_ZEPHYR_2027_CONFIG,
    });
  } catch {
    return NextResponse.json(
      { error: "Backend service unavailable" },
      { status: 502 },
    );
  }
}

export async function PUT(req: NextRequest) {
  const token = await getPlatformAdminToken();
  if (!token) return unauthorized("Platform admin authentication required");

  try {
    const body = await req.text();
    const res = await fetch(backendUrl("/site-config"), {
      method: "PUT",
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
        { error: data?.error || "Failed to save site configuration" },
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
