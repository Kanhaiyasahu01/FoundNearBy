import { usdToMicroUsd } from "../core/money";

/**
 * The policy for spending real money on the live host (rule 40). It has two profiles, chosen by one setting:
 *
 * - **Test profile** (the default everywhere except production): strict fences while real calls are being proven on a small
 *   credit. Only listed businesses, a test budget, a limit on points per scan, a balance reserve, a pause switch, and the screen
 *   asks for a tick on every real scan. A half-set test guard keeps real spending off.
 * - **Production profile** (`NODE_ENV=production`, or `LOCAL_INTEL_TEST_GUARD=off`): nothing the user can see or trip over.
 *   Any business may scan; there is no tick, no cost on the screen and no test budget. The money limits that protect the
 *   platform stay (the monthly cap per business and the platform's daily cap), plus the pause switch and a balance floor.
 *
 * The profile only changes which fences apply. The caps and the "never buy the same scan twice" rules apply in both.
 */
export type LiveGuard = {
  /** True for the test profile. The screen shows the real-data limits and asks for a tick only in this profile. */
  readonly testMode: boolean;
  /** Businesses allowed to make real scans. Null means any business (production). */
  readonly allowedSubjects: ReadonlySet<string> | null;
  /** Total real spend allowed while testing. Null means no test budget (production). */
  readonly testBudgetMicroUsd: number | null;
  /** The most points one real scan may buy. Null means the plan's own limit applies (production). */
  readonly maxPointsPerScan: number | null;
  /** The account balance that must stay untouched after a scan. */
  readonly minBalanceMicroUsd: number;
  /** When true a scan is refused if the balance cannot be read (test). Production proceeds; the caps still bound the spend. */
  readonly requireKnownBalance: boolean;
  /** A kill switch: while true no real scan is bought, whatever else is set. */
  readonly paused: boolean;
};

/** Defaults for the test profile: a 5 x 5 grid at most, and $0.20 kept in reserve. */
export const LIVE_TEST_DEFAULTS = {
  maxPointsPerScan: 25,
  minBalanceMicroUsd: 200_000,
} as const;

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value?.trim());
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

function nonNegativeUsd(value: string | undefined, fallbackMicroUsd: number): number {
  const trimmed = value?.trim();
  if (!trimmed) return fallbackMicroUsd;
  const usd = Number(trimmed);
  return Number.isFinite(usd) && usd >= 0 ? usdToMicroUsd(usd) : fallbackMicroUsd;
}

/**
 * Whether the test profile applies. `LOCAL_INTEL_TEST_GUARD=on` or `off` decides explicitly (so production behaviour can be
 * tried on a laptop, or the fences kept on a staging server). Unset, it is on everywhere except `NODE_ENV=production`.
 */
export function testGuardEnabled(env: Record<string, string | undefined>): boolean {
  const explicit = env.LOCAL_INTEL_TEST_GUARD?.trim().toLowerCase();
  if (explicit === "on") return true;
  if (explicit === "off") return false;
  return env.NODE_ENV !== "production";
}

/**
 * Reads the policy for the live host. In the test profile the required settings are `LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS` (a
 * comma-separated list) and `LOCAL_INTEL_TEST_BUDGET_USD` (a positive amount); with either missing this returns null and real
 * spending stays off. Optional: `LOCAL_INTEL_TEST_MAX_POINTS`, `LOCAL_INTEL_TEST_MIN_BALANCE_USD`. In the production profile
 * nothing is required; optional: `LOCAL_INTEL_MIN_BALANCE_USD` (default 0). In both, `LOCAL_INTEL_LIVE_PAUSED=true` is the
 * kill switch. A bad optional value falls back to the safe default, never to "no limit".
 */
export function readLiveGuard(env: Record<string, string | undefined>): LiveGuard | null {
  const paused = env.LOCAL_INTEL_LIVE_PAUSED?.trim().toLowerCase() === "true";

  if (!testGuardEnabled(env)) {
    return {
      testMode: false,
      allowedSubjects: null,
      testBudgetMicroUsd: null,
      maxPointsPerScan: null,
      minBalanceMicroUsd: nonNegativeUsd(env.LOCAL_INTEL_MIN_BALANCE_USD, 0),
      requireKnownBalance: false,
      paused,
    };
  }

  const subjects = (env.LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  const budget = Number(env.LOCAL_INTEL_TEST_BUDGET_USD?.trim());
  if (subjects.length === 0 || !Number.isFinite(budget) || budget <= 0) return null;
  return {
    testMode: true,
    allowedSubjects: new Set(subjects),
    testBudgetMicroUsd: usdToMicroUsd(budget),
    maxPointsPerScan: positiveInt(env.LOCAL_INTEL_TEST_MAX_POINTS, LIVE_TEST_DEFAULTS.maxPointsPerScan),
    minBalanceMicroUsd: nonNegativeUsd(env.LOCAL_INTEL_TEST_MIN_BALANCE_USD, LIVE_TEST_DEFAULTS.minBalanceMicroUsd),
    requireKnownBalance: true,
    paused,
  };
}

/** The largest odd grid size whose points fit under `maxPoints` (at least the smallest allowed grid). */
export function largestGridWithin(maxPoints: number, minGridSize: number): number {
  let size = minGridSize;
  for (let next = minGridSize; next * next <= maxPoints; next += 2) size = next;
  return size;
}
