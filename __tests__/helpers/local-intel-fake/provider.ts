import { getLocalDataProvider } from "@/server/local-intel/factory";
import type { LocalDataProvider, MapsRankRequest } from "@/server/local-intel/ports/local-data-provider";
import type { HttpTransport } from "@/server/local-intel/ports/transport";
import { SANDBOX_ENV } from "./env";
import { MARKET_US } from "./fixtures";

/** Builds a provider from the real factory with a replica transport, so the swap path itself is what gets tested. */
export function providerOn(transport: HttpTransport, env: Record<string, string> = SANDBOX_ENV): LocalDataProvider {
  const provider = getLocalDataProvider(env, { transport, sleep: async () => undefined, random: () => 0 });
  if (provider === null) throw new Error("test setup: the factory returned no provider");
  return provider;
}

/** A valid map-rank request, with overrides. */
export function mapsRequest(correlationKey: string, overrides: Partial<MapsRankRequest> = {}): MapsRankRequest {
  return {
    subjectRef: "subject-1",
    correlationKey,
    keyword: "pharmacy",
    languageCode: "en",
    point: MARKET_US.center,
    ...overrides,
  };
}

/** `count` valid requests with keys `k1..kN`. */
export function manyRequests(count: number): MapsRankRequest[] {
  return Array.from({ length: count }, (_, i) => mapsRequest(`k${i + 1}`));
}
