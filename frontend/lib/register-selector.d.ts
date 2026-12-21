export function getEventDisplayName(
  event: { name?: string; title?: string } | null | undefined,
): string;

export function matchesClubDirectorySearch(
  club:
    | {
        name?: string;
        slug?: string;
        events?: Array<{ name?: string; title?: string }>;
      }
    | null
    | undefined,
  query: string,
): boolean;
