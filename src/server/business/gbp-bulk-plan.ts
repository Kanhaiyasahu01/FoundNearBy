import { buildImportDraft } from "@/server/business/gbp-import-draft";
import { profileSchema, type ProfileInput } from "@/server/business/schemas";
import type { GbpLocation } from "@/server/channels/gbp/types";

export type BulkImportPlan = {
  /** Complete, validated profiles that can be created without asking the owner more. */
  ready: readonly { location: GbpLocation; profile: ProfileInput }[];
  /** Listings with gaps (or invalid values): the owner fills them in one at a time. */
  needsDetails: readonly GbpLocation[];
  /** Already a business in this workspace. */
  alreadyAdded: number;
  /** Linked to another FoundNearBy account. */
  linkedElsewhere: number;
  /** Complete listings left out so the workspace stays within its business limit. */
  overLimit: number;
};

type PlanInput = {
  /** Only the locations the owner ticked, as re-read from the provider. */
  selected: readonly GbpLocation[];
  ownLinked: ReadonlySet<string>;
  linkedElsewhere: ReadonlySet<string>;
  /** How many more businesses the workspace may hold. */
  slots: number;
};

/**
 * Decide what a multi-location import may do, without touching anything.
 *
 * Drafts are built with NO existing business (`null`), so one location's saved
 * phone, website, description or services can never fill another's gaps. A
 * listing is "ready" only when nothing starter-required is missing AND the same
 * `profileSchema` the review form uses accepts it; everything else goes to the
 * normal review form so nothing incomplete becomes canonical.
 */
export function planBulkImport(input: PlanInput): BulkImportPlan {
  const ready: { location: GbpLocation; profile: ProfileInput }[] = [];
  const needsDetails: GbpLocation[] = [];
  let alreadyAdded = 0;
  let linkedElsewhere = 0;
  let overLimit = 0;

  for (const location of input.selected) {
    if (input.ownLinked.has(location.resourceName)) {
      alreadyAdded += 1;
      continue;
    }
    if (input.linkedElsewhere.has(location.resourceName)) {
      linkedElsewhere += 1;
      continue;
    }
    const { draft, missing } = buildImportDraft(location, null);
    const parsed = profileSchema.safeParse({ ...draft, googleProfileUrl: "" });
    if (missing.length > 0 || !parsed.success) {
      needsDetails.push(location);
      continue;
    }
    if (ready.length >= input.slots) {
      overLimit += 1;
      continue;
    }
    ready.push({ location, profile: parsed.data });
  }

  return { ready, needsDetails, alreadyAdded, linkedElsewhere, overLimit };
}
