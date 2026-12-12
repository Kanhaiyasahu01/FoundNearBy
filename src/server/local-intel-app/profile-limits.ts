import {
  GRID_BOUNDS,
  LIMIT_CEILINGS,
  STANDARD_DEFAULT_LIMITS,
  largestGridWithin,
  resolveLimits,
  type Limits,
  type LiveGuard,
} from "@/server/local-intel";

/**
 * The limits an owner works within, by profile. Production (and the free sandbox) use the plan's own limits: a leading competitor level.
 * While real scans are being tested the grid is held to the guard's point limit, so the setup form never offers a size a
 * real scan would refuse, and the scans-per-keyword allowance is raised to its ceiling so a small scan can be followed by a
 * bigger one in the same month. Neither change reaches production.
 */
export function limitsForProfile(liveGuard: LiveGuard | null): Limits {
  return resolveLimits(STANDARD_DEFAULT_LIMITS, {
    ...(liveGuard?.maxPointsPerScan != null ? { gridSize: largestGridWithin(liveGuard.maxPointsPerScan, GRID_BOUNDS.minGridSize) } : {}),
    ...(liveGuard?.testMode ? { scansPerMonth: LIMIT_CEILINGS.scansPerMonth } : {}),
  }).limits;
}
