import "server-only";

import {
  getBasemapProvider,
  getLocalDataProvider,
  readLiveGuard,
  readSpendCaps,
  testGuardEnabled,
  type BasemapProvider,
  type LiveGuard,
  type Limits,
  type LocalDataProvider,
  type SpendCaps,
} from "@/server/local-intel";
import { limitsForProfile } from "@/server/local-intel-app/profile-limits";

/** The module identifies each host app by this plain-text reference (no foreign keys to our tables). */
export const LOCAL_INTEL_APP_REF = "foundnearby";

/** Everything the app needs to talk to local-intel, built once from the environment. */
export type LocalIntelRuntime = {
  readonly provider: LocalDataProvider;
  readonly caps: SpendCaps;
  /** The live-test guard; null on the sandbox, where nothing costs money. */
  readonly liveGuard: LiveGuard | null;
  /**
   * True while the real-data test profile is active: the screen shows the limits, asks for a tick and shows the cost.
   * False in production, where none of that is shown. Always false on the sandbox.
   */
  readonly testProfile: boolean;
  /**
   * True in the testing version (anywhere the test guard is on): the Tools screen shows the "Set up from Google" and "Scan now"
   * buttons. False in production, where the AI agent does both by itself and the owner is shown no controls.
   */
  readonly manualControls: boolean;
  /**
   * True when the agent starts the monthly scans by itself: production profile only, and only when `LOCAL_INTEL_AUTO_SCAN=on`.
   * Off by default so no real money is spent on every business until the owner decides who gets scans. Never on while testing.
   */
  readonly agentScans: boolean;
  /** The limits for every business today. A plan or per-business layer can be added here later with no module change. */
  readonly limits: Limits;
  /**
   * Whether competitor names and addresses may be kept. Sample (sandbox) data is not real, so it may carry them; for real
   * data this stays off until the owner accepts the storage decision and sets `LOCAL_INTEL_STORE_COMPETITOR_IDENTITY=true`.
   */
  readonly storeCompetitorIdentity: boolean;
  /**
   * Draws the map background behind the heat map from our own map data, or null when none is set up (the screen then keeps its plain
   * background). Independent of the ranking provider: swapping either is a settings change.
   */
  readonly basemap: BasemapProvider | null;
};

const globalForRuntime = globalThis as unknown as { localIntelRuntime?: LocalIntelRuntime | null };

/**
 * The provider and settings, built once per process (so the reference client's cost tripwire lasts), or null when
 * local-intel is not set up. Null means the screen says "not set up": there is no fallback and no built-in data.
 */
export function getLocalIntelRuntime(): LocalIntelRuntime | null {
  if (globalForRuntime.localIntelRuntime !== undefined) return globalForRuntime.localIntelRuntime;
  const provider = getLocalDataProvider(process.env);
  const liveGuard = provider === null || provider.isSandbox ? null : readLiveGuard(process.env);
  globalForRuntime.localIntelRuntime =
    provider === null
      ? null
      : {
          provider,
          caps: readSpendCaps(process.env),
          liveGuard,
          testProfile: liveGuard?.testMode ?? false,
          manualControls: testGuardEnabled(process.env),
          agentScans: !testGuardEnabled(process.env) && process.env.LOCAL_INTEL_AUTO_SCAN?.trim().toLowerCase() === "on",
          limits: limitsForProfile(liveGuard),
          storeCompetitorIdentity: provider.isSandbox || process.env.LOCAL_INTEL_STORE_COMPETITOR_IDENTITY === "true",
          basemap: getBasemapProvider(process.env),
        };
  return globalForRuntime.localIntelRuntime;
}
