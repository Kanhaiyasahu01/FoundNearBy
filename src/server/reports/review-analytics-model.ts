/** Raw aggregates the loader reads from the DB for one report window. */
export type ReviewAnalyticsInput = {
  /** Reviews written in the window, grouped by star (null = no rating). */
  byStar: readonly { star: number | null; count: number; isTestData?: boolean }[];
  /** Average of the window before this one, for the trend arrow. */
  prior: { average: number | null; count: number };
  /** Reviews in the window that have an owner reply. */
  repliedCount: number;
  /** Review-to-reply gaps (minutes) for a bounded sample of replied reviews. */
  replyMinutes: readonly number[];
};

export type ReviewAnalytics = {
  total: number;
  /** True when any counted review came from a test backend (not real Google). */
  includesTestData: boolean;
  /** Mean of rated reviews, one decimal; null when none are rated. */
  averageRating: number | null;
  /** This window minus the prior one; null when either side has no ratings. */
  ratingChange: number | null;
  /** Always five rows, 5 → 1, so the bars keep a fixed layout. */
  distribution: readonly { star: 1 | 2 | 3 | 4 | 5; count: number }[];
  /** Share of reviews that have a reply (0-100); null when no reviews. */
  repliedPercent: number | null;
  medianReplyMinutes: number | null;
  /** How many replies the median is based on (be honest about small samples). */
  replySampleSize: number;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Median of a list; null for an empty one. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Fold DB aggregates into the owner-facing numbers. Pure, so rounding, the
 * trend rule and the "no data" cases are unit-tested. Negative reply gaps
 * (clock skew, edited replies) are dropped rather than averaged in.
 */
export function buildReviewAnalytics(
  input: ReviewAnalyticsInput
): ReviewAnalytics {
  const total = input.byStar.reduce((sum, row) => sum + row.count, 0);

  let ratedCount = 0;
  let ratedSum = 0;
  const counts = new Map<number, number>();
  for (const row of input.byStar) {
    if (row.star === null || row.star < 1 || row.star > 5) continue;
    ratedCount += row.count;
    ratedSum += row.star * row.count;
    counts.set(row.star, (counts.get(row.star) ?? 0) + row.count);
  }
  const average = ratedCount > 0 ? round1(ratedSum / ratedCount) : null;
  const priorAverage =
    input.prior.average !== null && input.prior.count > 0
      ? round1(input.prior.average)
      : null;

  const gaps = input.replyMinutes.filter((m) => m >= 0);
  const medianGap = median(gaps);

  return {
    total,
    includesTestData: input.byStar.some((row) => row.isTestData === true),
    averageRating: average,
    ratingChange:
      average !== null && priorAverage !== null
        ? round1(average - priorAverage)
        : null,
    distribution: ([5, 4, 3, 2, 1] as const).map((star) => ({
      star,
      count: counts.get(star) ?? 0,
    })),
    repliedPercent:
      total > 0 ? Math.round((input.repliedCount / total) * 100) : null,
    medianReplyMinutes: medianGap === null ? null : Math.round(medianGap),
    replySampleSize: gaps.length,
  };
}

/** "42 min", "3 h", "2 days": short and honest at every scale. */
export function formatReplyDuration(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  const hours = minutes / 60;
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} days`;
}
