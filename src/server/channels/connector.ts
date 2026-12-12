import type { Channel, ChannelStatus } from "@/generated/prisma/enums";

/**
 * Contract every channel integration (Google Business Profile first) must
 * implement. Module 1 only RECORDS channel links; connectors are added later
 * without touching onboarding, because the profile never depends on a channel:
 *
 *  - Google sign-in stays profile/email only. The Business Profile scope
 *    (`business.manage`) is requested later via a separate, optional
 *    "Connect Google" step, so login and onboarding are never gated on it.
 *  - A connector maps a ChannelProfile to the remote profile (externalId),
 *    reads/pushes facts, and moves `status` towards CONNECTED/FAILED.
 *  - Nothing is reported as published until the platform confirms it.
 */
export interface ChannelConnector {
  readonly channel: Channel;
  /** True when credentials/API access for this channel exist in this deployment. */
  isConfigured(): boolean;
  /** Begin the owner-approved connection; resolves to the URL to redirect to. */
  beginConnect(input: {
    locationId: string;
    returnTo: string;
  }): Promise<{ redirectUrl: string }>;
  /** Re-check the remote profile and report the honest current status. */
  refreshStatus(input: { locationId: string }): Promise<ChannelStatus>;
}
