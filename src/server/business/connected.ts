import type { LocationSnapshot } from "@/server/business/access";

/**
 * True when this business's primary location is linked to a Google listing we can read.
 * For such a listing Google leads (ADR 0031): name, description, website, phone, hours and
 * address come from Google and are not editable in FoundNearBy. Pure.
 */
export function hasConnectedListing(location: Pick<LocationSnapshot, "channels"> | null): boolean {
  return (
    location !== null &&
    location.channels.some(
      (channel) =>
        channel.channel === "GOOGLE_BUSINESS_PROFILE" &&
        channel.status === "CONNECTED" &&
        Boolean(channel.externalId)
    )
  );
}
