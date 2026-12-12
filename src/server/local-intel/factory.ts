import "server-only";

import { readLiveGuard } from "./config/live-guard";
import type { BasemapProvider } from "./ports/basemap-provider";
import type { LocalDataProvider } from "./ports/local-data-provider";
import type { HttpTransport } from "./ports/transport";
import { DataForSeoClient } from "./providers/dataforseo/client";
import { DATAFORSEO_HOSTS, readDataForSeoConfig } from "./providers/dataforseo/config";
import { createFetchTransport } from "./providers/dataforseo/fetch-transport";
import { DataForSeoProvider } from "./providers/dataforseo/provider";
import { DataForSeoReferenceClient } from "./providers/dataforseo/reference-client";
import { readProtomapsConfig } from "./providers/protomaps/config";
import { createProtomapsBasemap, remotePmtilesSource, type TileSource } from "./providers/protomaps/provider";

/** Things the factory can be handed in place of the real ones for the base map. Tests pass a source; the app passes nothing. */
export type BasemapProviderDeps = { readonly source?: TileSource };

/**
 * Picks the base map drawer from `LOCAL_INTEL_BASEMAP_PMTILES_URL`. Fails closed: unset or not an https `.pmtiles` address
 * returns null and the screen keeps its plain background; nothing is fetched and no public map server is ever used on our own.
 * Reads the map file with small range requests, never whole. Takes `env` and `deps` so tests need neither `process.env` nor the network.
 */
export function getBasemapProvider(
  env: Record<string, string | undefined> = process.env,
  deps: BasemapProviderDeps = {},
): BasemapProvider | null {
  const config = readProtomapsConfig(env);
  if (config === null) return null;
  return createProtomapsBasemap({ source: deps.source ?? remotePmtilesSource(config.url) });
}

/** Things the factory can be handed in place of the real ones. Tests pass these; the app passes nothing. */
export type LocalDataProviderDeps = {
  readonly transport?: HttpTransport;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
};

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Picks the data provider from `LOCAL_INTEL_PROVIDER` (only `dataforseo` exists). Fails closed: an unset or unknown value,
 * or any missing or unrecognised credential or environment, returns null and every caller treats null as "not set up".
 * There is no fallback credential and no built-in data (rules 8 and 16). This is the only file that reads these settings
 * or names a vendor outside `providers/`, so moving between sandbox and live, or to another vendor, is a settings change.
 *
 * **While the live host is selected, every paid method stays switched off** (the provider answers "unsupported") unless a
 * complete live-test guard is set (`LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS` and `LOCAL_INTEL_TEST_BUDGET_USD`). With it, paid
 * calls work only for the listed subjects, and the spend ledger enforces the test budget and the caps. Without it, only the
 * free balance call works.
 *
 * Takes `env` and `deps` so tests need neither `process.env` nor the network.
 */
export function getLocalDataProvider(
  env: Record<string, string | undefined> = process.env,
  deps: LocalDataProviderDeps = {},
): LocalDataProvider | null {
  if (env.LOCAL_INTEL_PROVIDER?.trim().toLowerCase() !== "dataforseo") return null;
  const config = readDataForSeoConfig(env);
  if (config === null) return null;

  const transport = deps.transport ?? createFetchTransport(globalThis.fetch.bind(globalThis));
  const clientDeps = { transport, sleep: deps.sleep ?? realSleep, random: deps.random ?? Math.random };
  const client = new DataForSeoClient(config.baseUrl, config.login, config.password, clientDeps);
  // The reference client always uses the live host, whatever mode is selected (rule 41).
  const liveClient =
    config.mode === "live"
      ? client
      : new DataForSeoClient(DATAFORSEO_HOSTS.live, config.login, config.password, clientDeps);

  // Real spending needs a complete live-test guard (rule 40); the sandbox costs nothing and needs none.
  const liveGuard = config.mode === "live" ? readLiveGuard(env) : null;

  return new DataForSeoProvider({
    mode: config.mode,
    client,
    reference: new DataForSeoReferenceClient(liveClient),
    paidCallsEnabled: config.mode === "sandbox" || liveGuard !== null,
    liveGuard,
  });
}
