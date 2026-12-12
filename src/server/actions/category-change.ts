import {
  type CategoryValue,
  categoryValueSchema,
} from "@/server/actions/payload";
import {
  GBP_CATEGORY_ID_PATTERN,
  GBP_MAX_ADDITIONAL_CATEGORIES,
  type GbpCategorySet,
} from "@/server/channels/gbp/types";

/** What the owner asked for: ONE additional category added or removed. */
export type CategoryChange =
  | { kind: "add"; id: string; name: string }
  | { kind: "remove"; id: string };

export type CategoryProposal =
  | { ok: true; value: CategoryValue; current: CategoryValue }
  | { ok: false; error: string };

/** Convert Google's set to the stored action value (names for display, ids for the write). */
export function toCategoryValue(set: GbpCategorySet): CategoryValue | null {
  if (!set.primary) return null;
  return {
    primary: { id: set.primary.id, name: set.primary.displayName },
    additional: set.additional.map((c) => ({ id: c.id, name: c.displayName })),
  };
}

/**
 * Build the WHOLE category set to write from what Google shows NOW plus one
 * owner change. The primary always comes from `current`, never from the request,
 * so this flow can never change the main category (that needs its own
 * confirmation, ADR 0025). Names for an added category are display-only; the
 * write uses ids and Google validates them.
 */
export function buildCategoryProposal(
  currentSet: GbpCategorySet,
  change: CategoryChange
): CategoryProposal {
  const current = toCategoryValue(currentSet);
  if (!current) {
    return { ok: false, error: "Your Google profile has no main category on Google to build on." };
  }
  if (!GBP_CATEGORY_ID_PATTERN.test(change.id)) {
    return { ok: false, error: "That category is not valid." };
  }

  let additional = current.additional;
  if (change.kind === "add") {
    const name = change.name.trim().slice(0, 120);
    if (!name) return { ok: false, error: "That category has no name." };
    if (change.id === current.primary.id) {
      return { ok: false, error: "That is already your main category." };
    }
    if (additional.some((c) => c.id === change.id)) {
      return { ok: false, error: "That category is already on your Google profile." };
    }
    if (additional.length >= GBP_MAX_ADDITIONAL_CATEGORIES) {
      return {
        ok: false,
        error: `Google allows ${GBP_MAX_ADDITIONAL_CATEGORIES} extra categories. Remove one first.`,
      };
    }
    additional = [...additional, { id: change.id, name }];
  } else {
    if (change.id === current.primary.id) {
      return { ok: false, error: "The main category cannot be removed here." };
    }
    if (!additional.some((c) => c.id === change.id)) {
      return { ok: false, error: "That category is not on your Google profile any more." };
    }
    additional = additional.filter((c) => c.id !== change.id);
  }

  const value = categoryValueSchema.safeParse({ primary: current.primary, additional });
  if (!value.success) return { ok: false, error: "That change is not valid." };
  return { ok: true, value: value.data, current };
}
