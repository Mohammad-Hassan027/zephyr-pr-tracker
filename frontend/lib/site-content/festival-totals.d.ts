export type FestivalTotals = {
  year: number;
  publishedEventCount: number | null;
  publishedChapterCount: number | null;
};

export function formatFestivalCount(
  count: number | null | undefined,
  noun: string,
  unavailableLabel: string,
): string;

export function replaceFestivalCountCopy(text: string, totals?: FestivalTotals | null): string;

export function preparePublicSiteConfig<T extends object>(
  config: T,
  totals?: FestivalTotals | null,
): T;
