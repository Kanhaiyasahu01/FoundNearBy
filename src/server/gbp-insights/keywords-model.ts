import type {
  GbpMonthlyRange,
  GbpSearchKeyword,
} from "@/server/channels/gbp/types";

/** How many phrases the card shows. */
export const KEYWORDS_SHOWN = 12;

/** How many whole months back the pull looks (Google reports each month once it is complete). */
export const KEYWORD_MONTHS = 3;

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The last three complete months before `now`'s month, as a range. The current month is left out because
 * Google fills a month in only after it ends. Pure.
 */
export function defaultKeywordRange(now: Date = new Date()): GbpMonthlyRange {
  const endIndex = now.getUTCFullYear() * 12 + now.getUTCMonth() - 1;
  const startIndex = endIndex - (KEYWORD_MONTHS - 1);
  const month = (index: number) => ({ year: Math.floor(index / 12), month: (index % 12) + 1 });
  return { startMonth: month(startIndex), endMonth: month(endIndex) };
}

/** "Aug to Oct 2026", or "Nov 2026 to Jan 2027" across a year end. Pure. */
export function keywordRangeLabel(range: GbpMonthlyRange): string {
  const start = range.startMonth;
  const end = range.endMonth;
  const startName = MONTH_NAMES[start.month - 1];
  const endName = MONTH_NAMES[end.month - 1];
  if (start.year === end.year) return `${startName} to ${endName} ${end.year}`;
  return `${startName} ${start.year} to ${endName} ${end.year}`;
}

/** One row on the card. */
export type KeywordRow = {
  keyword: string;
  /** What to show: "1,240 people", or "fewer than 15 people" when Google only gives a ceiling. */
  label: string;
  /** The exact count, or null when Google gave only a ceiling. */
  count: number | null;
  /** Width of the bar, 0 to 100, relative to the biggest exact count; 0 for a ceiling. */
  barPercent: number;
};

function people(n: number): string {
  return `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;
}

/**
 * The phrases to show, biggest first. Exact counts come first, largest to smallest; phrases Google
 * reports only as "fewer than N" follow, with the smaller ceiling last. Duplicate phrases are merged and
 * empty ones dropped. Pure.
 */
export function topKeywords(all: readonly GbpSearchKeyword[], limit: number = KEYWORDS_SHOWN): KeywordRow[] {
  const merged = new Map<string, GbpSearchKeyword>();
  for (const item of all) {
    const keyword = item.keyword.trim().toLowerCase();
    if (!keyword) continue;
    const seen = merged.get(keyword);
    if (!seen) {
      merged.set(keyword, { ...item, keyword });
    } else if (item.count !== null) {
      // The same phrase twice: add exact counts, never mix an exact count with a ceiling.
      merged.set(keyword, {
        keyword,
        count: (seen.count ?? 0) + item.count,
        belowThreshold: null,
      });
    }
  }
  const ordered = [...merged.values()].sort((a, b) => {
    if (a.count !== null && b.count !== null) return b.count - a.count || a.keyword.localeCompare(b.keyword);
    if (a.count !== null) return -1;
    if (b.count !== null) return 1;
    return (b.belowThreshold ?? 0) - (a.belowThreshold ?? 0) || a.keyword.localeCompare(b.keyword);
  });
  const biggest = ordered.find((item) => item.count !== null)?.count ?? 0;
  return ordered.slice(0, Math.max(limit, 0)).map((item) => ({
    keyword: item.keyword,
    count: item.count,
    label:
      item.count !== null
        ? people(item.count)
        : `fewer than ${(item.belowThreshold ?? 0).toLocaleString("en-IN")} people`,
    barPercent: item.count !== null && biggest > 0 ? Math.max(Math.round((item.count / biggest) * 100), 4) : 0,
  }));
}
