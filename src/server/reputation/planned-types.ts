export type ReviewsSyncPlan = {
  connected: boolean;
  lastReviewsSyncAt: Date | null;
  /** Minutes until the next due poll; 0 when overdue or never synced. */
  minutesUntilNext: number | null;
};
