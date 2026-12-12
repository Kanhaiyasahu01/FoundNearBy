import type { GbpProviderId } from "@/server/channels/gbp/types";

/**
 * `ChannelProfile.externalId` convention for Google Business Profile rows:
 * `<provider>:<locations/ID>` (for example `sandbox:locations/123`). Keeping the
 * provider in the id lets us tell a test-sandbox connection from a real Google
 * one without a schema change, so the sandbox can never be reported as Google.
 */
export function formatGbpExternalId(
  provider: GbpProviderId,
  locationResourceName: string
): string {
  return `${provider}:${locationResourceName}`;
}

function isGbpProviderId(value: string): value is GbpProviderId {
  return value === "local" || value === "sandbox" || value === "google";
}

/** Split a stored external id back into provider + resource; null if it is not ours. */
export function parseGbpExternalId(
  externalId: string | null | undefined
): { provider: GbpProviderId; resourceName: string } | null {
  if (!externalId) return null;
  const separator = externalId.indexOf(":");
  if (separator === -1) return null;
  const provider = externalId.slice(0, separator);
  const resourceName = externalId.slice(separator + 1);
  if (!isGbpProviderId(provider) || !resourceName) return null;
  return { provider, resourceName };
}

const LOCATION_RESOURCE = /^(?:accounts\/[\w-]+\/)?locations\/[\w-]+$/;

/** Shape check for a location resource name taken from a URL or form field. */
export function isLocationResourceName(value: string | undefined): value is string {
  return typeof value === "string" && LOCATION_RESOURCE.test(value);
}

/**
 * True when this channel row came from a test backend (the hosted sandbox or
 * the local replica), not real Google. Such rows must never count as evidence
 * of a real Google profile or be shown as published on Google.
 */
export function isTestBackendExternalId(
  externalId: string | null | undefined
): boolean {
  const parsed = parseGbpExternalId(externalId);
  return parsed !== null && parsed.provider !== "google";
}
