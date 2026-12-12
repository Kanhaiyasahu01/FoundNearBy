import type { LiveGuard } from "../config/live-guard";
import type { SpendCaps } from "../config/caps";
import type { DataSource } from "../ports/domain";
import { assertMicroUsd, formatMicroUsd } from "./money";

/**
 * What has already been spent or set aside, read from the ledger inside the same locked step that records the new
 * reservation, so two requests cannot both squeeze under a cap (rule 26).
 */
export type SpendSnapshot = {
  /** This subject's settled and reserved live spend this calendar month. */
  readonly subjectMonthMicroUsd: number;
  /** The whole platform's settled and reserved live spend today. */
  readonly platformDayMicroUsd: number;
  /** All live spend since testing began, against the test budget. */
  readonly liveTestMicroUsd: number;
};

/** One thing the module wants to buy. */
export type SpendRequest = {
  readonly subjectRef: string;
  readonly dataSource: DataSource;
  /** The estimated cost, rounded up. */
  readonly estimateMicroUsd: number;
  /** How many search points the purchase buys. Checked against the live guard's per-scan limit. */
  readonly pointCount: number;
  /**
   * The live account balance read just before the purchase, in micro-USD, or null when it could not be read. Sandbox
   * purchases ignore it. A real purchase with an unknown balance is refused (fail closed).
   */
  readonly liveBalanceMicroUsd: number | null;
};

/** Why a purchase was refused. */
export type SpendRefusal =
  | "live_not_enabled"
  | "live_paused"
  | "live_subject_not_allowed"
  | "live_test_points"
  | "live_balance_unknown"
  | "live_balance_low"
  | "live_test_budget"
  | "monthly_cap"
  | "daily_cap";

/** The decision. A refusal carries a plain sentence and what was left, so the screen can say it. */
export type SpendDecision =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: SpendRefusal;
      readonly message: string;
      /** What was left under the limit that refused, in micro-USD (never negative). Null when the limit is a yes/no. */
      readonly remainingMicroUsd: number | null;
    };

const refuse = (reason: SpendRefusal, message: string, remaining: number | null): SpendDecision => ({
  ok: false,
  reason,
  message,
  remainingMicroUsd: remaining === null ? null : Math.max(0, remaining),
});

/**
 * Decides whether a purchase may go ahead. Sandbox answers cost nothing and never count, so they always pass. A live
 * purchase must clear, in this order: the live guard is on, it is not paused, and then the fences that apply to the profile
 * (test only: the subject is on the list, the scan is within the point limit, the balance is known; both: it stays above the
 * reserve; test only: the test budget), then the monthly cap for the subject and the platform's daily cap. Spending exactly up to a limit is allowed; one micro-dollar
 * over is not. Pure: the caller supplies the snapshot, read under a lock, and the balance.
 */
export function decideSpend(
  request: SpendRequest,
  snapshot: SpendSnapshot,
  caps: SpendCaps,
  liveGuard: LiveGuard | null,
): SpendDecision {
  assertMicroUsd(request.estimateMicroUsd, "estimate");
  if (request.dataSource === "sandbox") return { ok: true };

  if (liveGuard === null) {
    return refuse("live_not_enabled", "Real scans are not switched on yet, so nothing was bought.", null);
  }
  if (liveGuard.paused) {
    return refuse("live_paused", "Real scans are paused, so nothing was bought.", null);
  }
  if (liveGuard.allowedSubjects !== null && !liveGuard.allowedSubjects.has(request.subjectRef)) {
    return refuse("live_subject_not_allowed", "This business is not on the list allowed for real test scans.", null);
  }
  if (liveGuard.maxPointsPerScan !== null && request.pointCount > liveGuard.maxPointsPerScan) {
    return refuse(
      "live_test_points",
      `A real test scan is limited to ${liveGuard.maxPointsPerScan} points, and this one has ${request.pointCount}. Choose a smaller grid.`,
      liveGuard.maxPointsPerScan,
    );
  }
  if (request.liveBalanceMicroUsd === null) {
    // Test: an unknown balance is never trusted. Production: carry on, the caps still bound what can be spent, and the
    // provider refuses a purchase the account cannot pay for.
    if (liveGuard.requireKnownBalance) {
      return refuse("live_balance_unknown", "The account balance could not be read, so nothing was bought. Try again in a moment.", null);
    }
  } else {
    const spendableBalance = request.liveBalanceMicroUsd - liveGuard.minBalanceMicroUsd;
    if (request.estimateMicroUsd > spendableBalance) {
      return refuse(
        "live_balance_low",
        `The account has ${formatMicroUsd(request.liveBalanceMicroUsd)} and ${formatMicroUsd(liveGuard.minBalanceMicroUsd)} is kept in reserve, so this ${formatMicroUsd(request.estimateMicroUsd)} scan was not bought.`,
        spendableBalance,
      );
    }
  }
  if (liveGuard.testBudgetMicroUsd !== null) {
    const testLeft = liveGuard.testBudgetMicroUsd - snapshot.liveTestMicroUsd;
    if (request.estimateMicroUsd > testLeft) {
      return refuse(
        "live_test_budget",
        `This scan needs ${formatMicroUsd(request.estimateMicroUsd)} but only ${formatMicroUsd(Math.max(0, testLeft))} is left of the real-test budget.`,
        testLeft,
      );
    }
  }
  const monthLeft = caps.monthlyPerSubjectMicroUsd - snapshot.subjectMonthMicroUsd;
  if (request.estimateMicroUsd > monthLeft) {
    return refuse(
      "monthly_cap",
      `This scan needs ${formatMicroUsd(request.estimateMicroUsd)} but only ${formatMicroUsd(Math.max(0, monthLeft))} is left of this month's limit for this business.`,
      monthLeft,
    );
  }
  const dayLeft = caps.dailyPlatformMicroUsd - snapshot.platformDayMicroUsd;
  if (request.estimateMicroUsd > dayLeft) {
    return refuse(
      "daily_cap",
      `Scans are paused for today across the service (${formatMicroUsd(Math.max(0, dayLeft))} of the daily limit is left and this scan needs ${formatMicroUsd(request.estimateMicroUsd)}). They resume tomorrow.`,
      dayLeft,
    );
  }
  return { ok: true };
}
