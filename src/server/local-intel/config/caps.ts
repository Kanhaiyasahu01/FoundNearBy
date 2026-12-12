import { usdToMicroUsd } from "../core/money";
import { testGuardEnabled } from "./live-guard";

/**
 * Spend caps (rule 26). Approved by the owner on 2026-11-30 ("go with it, like a leading competitor"): $2.50 a month per business
 * (the a leading competitor-level setup costs about $1.81, so this leaves headroom and a bug cannot burn much) and $0.50 a day across
 * the whole platform while only the test credit exists. Money is integer micro-USD.
 */
export type SpendCaps = {
  /** The most one subject may spend in a calendar month (UTC). */
  readonly monthlyPerSubjectMicroUsd: number;
  /** The most the whole platform may spend in a day (UTC). */
  readonly dailyPlatformMicroUsd: number;
};

/** The approved starting caps. */
export const DEFAULT_SPEND_CAPS: SpendCaps = {
  monthlyPerSubjectMicroUsd: 2_500_000,
  dailyPlatformMicroUsd: 500_000,
};

/**
 * The platform's daily cap when running in production and none is set. A cap of $0.50 is right for a test credit and would
 * stop real customers within minutes, so production starts higher. It is a safety net rather than a budget, and it is a
 * proposal the owner has not approved yet: set the real number with `LOCAL_INTEL_DAILY_CAP_USD` before taking customers.
 */
export const PRODUCTION_DAILY_CAP_MICRO_USD = 25_000_000;

/** Reads one optional dollar amount; anything missing, blank, negative or not a number means "use the default". */
function readUsd(value: string | undefined, fallbackMicroUsd: number): number {
  const trimmed = value?.trim();
  if (!trimmed) return fallbackMicroUsd;
  const usd = Number(trimmed);
  if (!Number.isFinite(usd) || usd < 0) return fallbackMicroUsd;
  return usdToMicroUsd(usd);
}

/**
 * The caps in force: `LOCAL_INTEL_MONTHLY_CAP_USD` and `LOCAL_INTEL_DAILY_CAP_USD` when set to a valid amount, otherwise the
 * approved defaults (in production the daily default is the higher safety net). A bad value never removes a cap: it falls back to the default instead.
 */
export function readSpendCaps(env: Record<string, string | undefined>): SpendCaps {
  const dailyDefault = testGuardEnabled(env) ? DEFAULT_SPEND_CAPS.dailyPlatformMicroUsd : PRODUCTION_DAILY_CAP_MICRO_USD;
  return {
    monthlyPerSubjectMicroUsd: readUsd(env.LOCAL_INTEL_MONTHLY_CAP_USD, DEFAULT_SPEND_CAPS.monthlyPerSubjectMicroUsd),
    dailyPlatformMicroUsd: readUsd(env.LOCAL_INTEL_DAILY_CAP_USD, dailyDefault),
  };
}
