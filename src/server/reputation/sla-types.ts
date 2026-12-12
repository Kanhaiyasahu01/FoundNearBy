export type ReviewReplySlaSnapshot = {
  awaitingCount: number;
  /** Age of the oldest awaiting review-reply draft, in minutes; null when none. */
  oldestAwaitingAgeMinutes: number | null;
};
