import "server-only";

import { prisma } from "@/lib/prisma";
import { Channel, ChannelStatus } from "@/generated/prisma/enums";
import type { GbpProviderId } from "@/server/channels/gbp/types";

/**
 * After an owner withdraws Google access, stop claiming the listing is
 * CONNECTED: nothing can read it any more, so it drops back to DISCOVERED.
 * The `externalId` stays on purpose, so the listing remains tied to this
 * workspace (no one else can import it) and reconnecting resumes cleanly.
 *
 * Scoped to the caller's organization and to links made through this provider,
 * so one workspace's disconnect never touches another's rows. Returns how many
 * links changed.
 */
export async function markGoogleListingsDisconnected(input: {
  organizationId: string;
  provider: GbpProviderId;
}): Promise<number> {
  const result = await prisma.channelProfile.updateMany({
    where: {
      channel: Channel.GOOGLE_BUSINESS_PROFILE,
      status: ChannelStatus.CONNECTED,
      externalId: { startsWith: `${input.provider}:` },
      location: { business: { organizationId: input.organizationId } },
    },
    data: { status: ChannelStatus.DISCOVERED },
  });
  return result.count;
}
