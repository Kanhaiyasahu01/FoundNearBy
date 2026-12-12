import "server-only";

import { prisma } from "@/lib/prisma";
import { isDemoEnabled, isDemoOrganization } from "@/server/demo/config";
import { getBasemapProvider, readSpendCaps, type LocalDataProvider } from "@/server/local-intel";
import { limitsForProfile } from "@/server/local-intel-app/profile-limits";
import { getLocalIntelRuntime, type LocalIntelRuntime } from "@/server/local-intel-app/runtime";

/** Screens only read these from the provider when no scan can be started. */
const SAMPLE_PROVIDER = {
  isSandbox: true,
  capabilities: () => ({ mapsRank: "supported" }),
} as unknown as LocalDataProvider;

/**
 * The ranking settings for one business's screens. A demo workspace reads its seeded sample scans with no
 * controls and no money figures, whatever real provider this server has. Everyone else gets the server's own.
 */
export async function getLocalIntelRuntimeForBusiness(businessId: string): Promise<LocalIntelRuntime | null> {
  if (!isDemoEnabled()) return getLocalIntelRuntime();
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
  if (!business || !isDemoOrganization(business.organizationId)) return getLocalIntelRuntime();
  return {
    provider: SAMPLE_PROVIDER,
    caps: readSpendCaps(process.env),
    liveGuard: null,
    testProfile: false,
    manualControls: false,
    agentScans: false,
    limits: limitsForProfile(null),
    storeCompetitorIdentity: true,
    basemap: getBasemapProvider(process.env),
  };
}
