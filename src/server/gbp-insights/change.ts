/** How one number moved against the same length of time before it. */
export type MetricChange = {
  direction: "up" | "down" | "same";
  /** Owner wording, e.g. "+3 vs previous 28 days". */
  text: string;
};

/**
 * Compare a total with the previous period. Small numbers are shown as plain differences
 * ("+1"), never as a percentage: "+100%" on one call is noise, not news. Null when there is
 * nothing to compare with. Pure.
 */
export function describeMetricChange(total: number, previous: number | null): MetricChange | null {
  if (previous === null) return null;
  const diff = total - previous;
  if (diff === 0) return { direction: "same", text: "Same as previous 28 days" };
  const sign = diff > 0 ? "+" : "−";
  return {
    direction: diff > 0 ? "up" : "down",
    text: `${sign}${Math.abs(diff).toLocaleString("en-IN")} vs previous 28 days`,
  };
}
