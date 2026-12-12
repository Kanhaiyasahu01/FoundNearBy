import "server-only";

import type { Workspace } from "@/server/business/access";
import { BUSINESS_LIST_LIMIT } from "@/server/business/limits";
import type { BulkImportPlan } from "@/server/business/gbp-bulk-plan";
import {
  GbpListingAlreadyLinkedError,
  saveImportedProfile,
} from "@/server/business/gbp-import";
import type { GbpProviderId } from "@/server/channels/gbp/types";

export type BulkImportResult = {
  created: readonly { businessId: string; name: string }[];
  /** Lost a race for a listing between the check and the write. */
  raced: number;
};

/** How many more businesses the workspace may hold (the switcher caps at this). */
export function remainingBusinessSlots(workspace: Workspace): number {
  return Math.max(0, BUSINESS_LIST_LIMIT - workspace.businesses.length);
}

/**
 * Create one business per ready listing, one transaction each, so a failure on
 * one never undoes the others. Always `new-business` mode: the active business
 * is never read or changed. The working workspace copy grows as businesses are
 * created, so only the first one can rename a placeholder organization.
 */
export async function importReadyLocations(
  workspace: Workspace,
  provider: GbpProviderId,
  ready: BulkImportPlan["ready"]
): Promise<BulkImportResult> {
  const created: { businessId: string; name: string }[] = [];
  let raced = 0;
  let current = workspace;

  for (const { location, profile } of ready) {
    try {
      const { businessId } = await saveImportedProfile(current, profile, {
        mode: "new-business",
        provider,
        locationResourceName: location.resourceName,
        placeId: location.placeId,
        verification: location.verification,
      });
      created.push({ businessId, name: profile.name });
      current = {
        ...current,
        businesses: [
          ...current.businesses,
          {
            id: businessId,
            name: profile.name,
            category: profile.category,
            onboardingStatus: "STARTER_COMPLETE",
          },
        ],
      };
    } catch (error) {
      if (!(error instanceof GbpListingAlreadyLinkedError)) throw error;
      raced += 1;
    }
  }
  return { created, raced };
}
