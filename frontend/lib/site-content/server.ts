import { backendUrl } from "@/lib/server-auth";
import { PUBLIC_CATALOG_TAG } from "@/lib/cache-revalidation";
import {
  DEFAULT_ZEPHYR_2027_CONFIG,
  mergeSiteConfig,
  type SiteConfig,
} from "./index";

export const SITE_CONFIG_TAG = "zephyr-site-config";

/**
 * Server-side loader for the active published Zephyr SiteConfig.
 * Falls back cleanly to DEFAULT_ZEPHYR_2027_CONFIG if backend is unreachable
 * or no custom configuration has been published yet.
 */
export async function getPublishedSiteConfig(): Promise<{
  config: SiteConfig;
  source: "database" | "default";
  publishedAt: string | null;
}> {
  try {
    const res = await fetch(backendUrl("/site-config"), {
      next: { revalidate: 60, tags: [SITE_CONFIG_TAG, PUBLIC_CATALOG_TAG] },
    });
    if (!res.ok) {
      return {
        config: DEFAULT_ZEPHYR_2027_CONFIG,
        source: "default",
        publishedAt: null,
      };
    }
    const payload = await res.json().catch(() => null);
    if (!payload || !payload.config) {
      return {
        config: DEFAULT_ZEPHYR_2027_CONFIG,
        source: "default",
        publishedAt: null,
      };
    }
    return {
      config: mergeSiteConfig(payload.config),
      source: payload.source === "database" ? "database" : "default",
      publishedAt: payload.publishedAt || null,
    };
  } catch {
    return {
      config: DEFAULT_ZEPHYR_2027_CONFIG,
      source: "default",
      publishedAt: null,
    };
  }
}
