import { LocalIntelCoreError } from "./errors";

/** Money is counted in micro-USD: 1,000,000 of them make one dollar. Integers only, so no charge is ever a float. */
export const MICRO_USD_PER_USD = 1_000_000;

/** Rounding a scaled float to three more places removes binary noise without touching real fractions of a micro-dollar. */
const FLOAT_NOISE_SCALE = 1_000;

/** Throws unless `value` is a non-negative whole number of micro-USD that is safe to add up. */
export function assertMicroUsd(value: number, label = "amount"): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new LocalIntelCoreError("INVALID_INPUT", `${label} must be a non-negative whole number of micro-USD`);
  }
}

/**
 * Converts dollars (a cap typed by an admin, a cost a vendor reports) to micro-USD. Rounds up by default, so a charge or a
 * cap is never undershot; pass "down" for a balance, which must never be overstated.
 */
export function usdToMicroUsd(usd: number, rounding: "up" | "down" = "up"): number {
  if (!Number.isFinite(usd) || usd < 0) {
    throw new LocalIntelCoreError("INVALID_INPUT", "dollars must be a non-negative number");
  }
  // Scale first, then round away binary float noise (0.1 * 1e6 is not exact), then round in the chosen direction.
  const scaled = Math.round(usd * MICRO_USD_PER_USD * FLOAT_NOISE_SCALE) / FLOAT_NOISE_SCALE;
  return rounding === "up" ? Math.ceil(scaled) : Math.floor(scaled);
}

/** Formats micro-USD as dollars with at least two decimals and as many more as the amount needs ($0.0006, $1.81). */
export function formatMicroUsd(microUsd: number): string {
  assertMicroUsd(microUsd);
  const whole = Math.trunc(microUsd / MICRO_USD_PER_USD);
  const fraction = String(microUsd % MICRO_USD_PER_USD)
    .padStart(6, "0")
    .replace(/0+$/, "")
    .padEnd(2, "0");
  return `$${whole}.${fraction}`;
}
