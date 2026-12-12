import "server-only";

import { cache } from "react";
import { logExpectedFailure } from "@/lib/safe-log";
import { parseGbpExternalId } from "@/server/channels/gbp/connection";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { ListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import type { GbpVerificationState } from "@/server/channels/gbp/types";

/**
 * Read WHY a listing is not in good standing, live from Google (one cheap, read-only call). Only
 * call it for an owner whose listing is already known to be not verified (it feeds the verify
 * screen and the chip), never for every owner on every page. Returns null when the backend does
 * not say or the call fails, and the screens then use the common "needs verification" wording.
 */
async function readVerificationState(
  organizationId: string,
  gate: Pick<ListingVerificationGate, "blocked" | "externalId">
): Promise<GbpVerificationState | null> {
  if (!gate.blocked || !gate.externalId) return null;
  const provider = getGbpProvider();
  const parsed = parseGbpExternalId(gate.externalId);
  if (!provider || !parsed || parsed.provider !== provider.id) return null;
  try {
    const state = await provider.getVerificationState({ organizationId }, parsed.resourceName);
    return state.kind === "unknown" ? null : state;
  } catch (error) {
    // Handled soft failure (for example Google not connected): warn, never the red dev overlay.
    logExpectedFailure("verification state read failed", error);
    return null;
  }
}

/** Per-request cached form for the screens. */
export const loadVerificationState = cache(readVerificationState);
