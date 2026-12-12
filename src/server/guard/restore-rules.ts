import { collapse } from "@/server/actions/gbp-diff";
import { categoryValueSchema, type CategoryValue } from "@/server/actions/payload";
import {
  GBP_MAX_ADDITIONAL_CATEGORIES,
  type GbpCategorySet,
} from "@/server/channels/gbp/types";
import {
  parseCategoriesData,
  parseServicesData,
  type CategoriesData,
} from "@/server/guard/snapshot";

/**
 * True for a recorded change that can be put back: made outside FoundNearBy and
 * recorded with its old and new value. Changes recorded before this existed have
 * none, so no restore is offered for them.
 */
export function canRestoreChange(change: {
  field: string;
  source: string;
  beforeData: unknown;
  afterData: unknown;
}): boolean {
  if (change.source !== "OUTSIDE") return false;
  if (change.field === "categories") {
    return parseCategoriesData(change.beforeData) !== null && parseCategoriesData(change.afterData) !== null;
  }
  if (change.field === "services") {
    return parseServicesData(change.beforeData) !== null && parseServicesData(change.afterData) !== null;
  }
  return false;
}

/** Same limits as the profile form, so what is added back is a profile the form would accept. */
const PROFILE_SERVICE_NAME_MAX = 80;
const PROFILE_SERVICES_MAX = 30;

export type CategoryRestore =
  | {
      ok: true;
      /** The whole category set to send: Google's main category now, plus the fixed extras. */
      value: CategoryValue;
      /** What Google shows now. */
      current: CategoryValue;
      /** Names the restore puts back, and names it takes off again (shown on the confirm screen). */
      putBack: string[];
      remove: string[];
    }
  | { ok: false; error: string };

/**
 * Undo ONE recorded categories change against what Google shows NOW (ADR 0028).
 * The change's old set is not written back wholesale: that would also wipe any
 * later category edit. Instead this re-adds what the change removed (if still
 * missing) and removes what it added (if still there). The main category always
 * comes from Google now, and a change to the main category is refused (that needs
 * its own confirmation, ADR 0025). Pure.
 */
export function planCategoryRestore(
  before: CategoriesData,
  after: CategoriesData,
  currentSet: GbpCategorySet
): CategoryRestore {
  if (before.primary?.id !== after.primary?.id) {
    return {
      ok: false,
      error: "Your main category was changed. Change it back on Google; FoundNearBy does not change it here.",
    };
  }
  if (!currentSet.primary) {
    return { ok: false, error: "Your Google profile has no main category on Google to build on." };
  }
  const primary = { id: currentSet.primary.id, name: currentSet.primary.displayName };
  const current: CategoryValue = {
    primary,
    additional: currentSet.additional.map((c) => ({ id: c.id, name: c.displayName })),
  };

  const beforeIds = new Set(before.additional.map((c) => c.id));
  const afterIds = new Set(after.additional.map((c) => c.id));
  const nowIds = new Set(current.additional.map((c) => c.id));

  const putBack = before.additional.filter(
    (c) => !afterIds.has(c.id) && !nowIds.has(c.id) && c.id !== primary.id
  );
  const remove = current.additional.filter((c) => !beforeIds.has(c.id) && afterIds.has(c.id));
  if (putBack.length === 0 && remove.length === 0) {
    return { ok: false, error: "Your categories are already back as they were." };
  }

  const removeIds = new Set(remove.map((c) => c.id));
  const additional = [...current.additional.filter((c) => !removeIds.has(c.id)), ...putBack];
  if (additional.length > GBP_MAX_ADDITIONAL_CATEGORIES) {
    return {
      ok: false,
      error: `Google allows ${GBP_MAX_ADDITIONAL_CATEGORIES} extra categories. Remove one on your categories card first.`,
    };
  }
  const value = categoryValueSchema.safeParse({ primary, additional });
  if (!value.success) return { ok: false, error: "That restore is not valid." };
  return {
    ok: true,
    value: value.data,
    current,
    putBack: putBack.map((c) => c.name),
    remove: remove.map((c) => c.name),
  };
}

export type ServiceRestore =
  | {
      ok: true;
      /** Names to add to the owner's profile (not already there, any case). */
      add: string[];
      /** Removed names the profile already holds: detection proposes those itself. */
      alreadyInProfile: number;
      /** Removed names left out because the profile form would refuse them. */
      skipped: number;
    }
  | { ok: false; error: string };

/**
 * Plan "add back to my profile" for a services change: the names the change
 * removed from Google that the owner's profile does not hold yet. Adding them to
 * the profile makes detection propose the Google add (with the owner's approval);
 * nothing is sent from here (ADR 0026: services are add-only and detection owns them).
 * Pure.
 */
export function planServiceRestore(
  beforeNames: readonly string[],
  afterNames: readonly string[],
  profileNames: readonly string[]
): ServiceRestore {
  const key = (name: string) => collapse(name).toLowerCase();
  const after = new Set(afterNames.map(key));
  const inProfile = new Set(profileNames.map(key));

  const seen = new Set<string>();
  const removed = beforeNames
    .map((name) => collapse(name))
    .filter((name) => {
      const k = key(name);
      if (!name || after.has(k) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  if (removed.length === 0) {
    return { ok: false, error: "That change did not remove any service." };
  }

  const alreadyInProfile = removed.filter((name) => inProfile.has(key(name))).length;
  const missing = removed.filter((name) => !inProfile.has(key(name)));
  const fits = missing.filter((name) => name.length <= PROFILE_SERVICE_NAME_MAX);
  const room = Math.max(0, PROFILE_SERVICES_MAX - profileNames.length);
  const add = fits.slice(0, room);
  return {
    ok: true,
    add,
    alreadyInProfile,
    skipped: missing.length - add.length,
  };
}
