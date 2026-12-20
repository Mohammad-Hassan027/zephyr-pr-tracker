import { revalidatePath, revalidateTag } from "next/cache";

export const PUBLIC_CATALOG_TAG = "public-catalog";

export function clubCatalogTag(clubSlug: string) {
  return `club-catalog:${clubSlug.trim().toLowerCase()}`;
}

/**
 * Purges Next.js Data Cache tags and ISR route caches for public club & event
 * pages whenever events, clubs, or seat capacities change.
 */
export function revalidatePublicCatalog(clubSlug?: string) {
  try {
    revalidateTag(PUBLIC_CATALOG_TAG, { expire: 0 });
    revalidateTag("zephyr-site-config", { expire: 0 });
    if (clubSlug) {
      const normalizedSlug = clubSlug.trim().toLowerCase();
      if (normalizedSlug) {
        revalidateTag(clubCatalogTag(normalizedSlug), { expire: 0 });
        revalidatePath(`/register/${encodeURIComponent(normalizedSlug)}`);
        revalidatePath(`/clubs/${encodeURIComponent(normalizedSlug)}`);
      }
    }

    revalidatePath("/");
    revalidatePath("/about");
    revalidatePath("/events");
    revalidatePath("/clubs");
    revalidatePath("/contact");
    revalidatePath("/sponsors");
    revalidatePath("/events/[slug]", "page");
    revalidatePath("/clubs/[clubSlug]", "page");
    revalidatePath("/register");
    revalidatePath("/register/[clubSlug]", "page");
    revalidatePath("/api/clubs-directory");
    revalidatePath("/sitemap.xml");
  } catch {
    // No-op when invoked outside a Next.js request/cache context (e.g. unit tests)
  }
}
