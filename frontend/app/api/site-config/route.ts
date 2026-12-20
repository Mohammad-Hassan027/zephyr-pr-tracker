import { NextResponse } from "next/server";
import { backendUrl } from "@/lib/server-auth";
import { DEFAULT_ZEPHYR_2027_CONFIG, mergeSiteConfig } from "@/lib/site-content";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(backendUrl("/site-config"), { cache: "no-store" });
    if (!res.ok) {
      return NextResponse.json({
        ok: true,
        source: "default",
        config: DEFAULT_ZEPHYR_2027_CONFIG,
        publishedAt: null,
      });
    }
    const payload = await res.json().catch(() => null);
    return NextResponse.json({
      ok: true,
      source: payload?.source || "default",
      config: mergeSiteConfig(payload?.config),
      publishedAt: payload?.publishedAt || null,
    });
  } catch {
    return NextResponse.json({
      ok: true,
      source: "default",
      config: DEFAULT_ZEPHYR_2027_CONFIG,
      publishedAt: null,
    });
  }
}
