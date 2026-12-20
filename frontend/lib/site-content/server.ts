import { backendUrl } from "@/lib/server-auth";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import {
  DEFAULT_ZEPHYR_2027_CONFIG,
  mergeSiteConfig,
  withFestivalTotals,
  type SiteConfig,
  type FestivalTotals,
} from "./index";

export const SITE_CONFIG_TAG = "zephyr-site-config";

function unavailableTotals(year: number): FestivalTotals {
  return {
    year,
    publishedEventCount: null,
    publishedChapterCount: null,
  };
}

/**
 * Server-side loader for the active published Zephyr SiteConfig.
 * Falls back cleanly to DEFAULT_ZEPHYR_2027_CONFIG if backend is unreachable
 * or no custom configuration has been published yet.
 */
export async function getPublishedSiteConfig(): Promise<{
  config: SiteConfig;
  festivalTotals: FestivalTotals;
  source: "database" | "default";
  publishedAt: string | null;
}> {
  try {
    const res = await fetch(backendUrl("/site-config"), {
      next: { revalidate: 60, tags: [SITE_CONFIG_TAG, PUBLIC_CATALOG_TAG] },
    });
    if (!res.ok) {
      const festivalTotals = unavailableTotals(DEFAULT_ZEPHYR_2027_CONFIG.edition.year);
      return {
        config: withFestivalTotals(DEFAULT_ZEPHYR_2027_CONFIG, festivalTotals),
        festivalTotals,
        source: "default",
        publishedAt: null,
      };
    }
    const payload = await res.json().catch(() => null);
    if (!payload || !payload.config) {
      const festivalTotals: FestivalTotals =
        payload?.festivalTotals || unavailableTotals(DEFAULT_ZEPHYR_2027_CONFIG.edition.year);
      return {
        config: withFestivalTotals(DEFAULT_ZEPHYR_2027_CONFIG, festivalTotals),
        festivalTotals,
        source: "default",
        publishedAt: null,
      };
    }
    const config = mergeSiteConfig(payload.config);
    const festivalTotals: FestivalTotals = payload.festivalTotals || {
      ...unavailableTotals(config.edition.year),
    };
    return {
      config: withFestivalTotals(config, festivalTotals),
      festivalTotals,
      source: payload.source === "database" ? "database" : "default",
      publishedAt: payload.publishedAt || null,
    };
  } catch {
    const festivalTotals = unavailableTotals(DEFAULT_ZEPHYR_2027_CONFIG.edition.year);
    return {
      config: withFestivalTotals(DEFAULT_ZEPHYR_2027_CONFIG, festivalTotals),
      festivalTotals,
      source: "default",
      publishedAt: null,
    };
  }
}
