import { NextResponse } from "next/server";
import { backendUrl } from "@/lib/server-auth";
import {
  DEFAULT_ZEPHYR_2027_CONFIG,
  mergeSiteConfig,
  withFestivalTotals,
  type FestivalTotals,
} from "@/lib/site-content";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(backendUrl("/site-config"), { cache: "no-store" });
    if (!res.ok) {
      const festivalTotals: FestivalTotals = {
        year: DEFAULT_ZEPHYR_2027_CONFIG.edition.year,
        publishedEventCount: null,
        publishedChapterCount: null,
      };
      return NextResponse.json({
        ok: true,
        source: "default",
        config: withFestivalTotals(DEFAULT_ZEPHYR_2027_CONFIG, festivalTotals),
        festivalTotals,
        publishedAt: null,
      });
    }
    const payload = await res.json().catch(() => null);
    const config = mergeSiteConfig(payload?.config);
    const festivalTotals: FestivalTotals = payload?.festivalTotals || {
      year: config.edition.year,
      publishedEventCount: null,
      publishedChapterCount: null,
    };
    return NextResponse.json({
      ok: true,
      source: payload?.source || "default",
      config: withFestivalTotals(config, festivalTotals),
      festivalTotals,
      publishedAt: payload?.publishedAt || null,
    });
  } catch {
    const festivalTotals: FestivalTotals = {
      year: DEFAULT_ZEPHYR_2027_CONFIG.edition.year,
      publishedEventCount: null,
      publishedChapterCount: null,
    };
    return NextResponse.json({
      ok: true,
      source: "default",
      config: withFestivalTotals(DEFAULT_ZEPHYR_2027_CONFIG, festivalTotals),
      festivalTotals,
      publishedAt: null,
    });
  }
}
