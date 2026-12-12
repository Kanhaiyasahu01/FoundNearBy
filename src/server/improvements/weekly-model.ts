import type { AttributeChange } from "@/server/actions/attribute-change";
import type { AttributeSuggestion } from "@/server/actions/attribute-suggest";

/** Statuses that mean a proposal is still on its way (waiting, approved, or being sent). */
export const OPEN_STATUSES = ["AWAITING_APPROVAL", "APPROVED", "RUNNING"] as const;

/** Prepare nothing new while this many items already wait for the owner. */
export const BACKPRESSURE = 10;

/** The score checks that say a (non-empty) description is weak. Empty descriptions are drafted by the daily check. */
const WEAK_DESCRIPTION_CHECKS = ["description_length", "description_local", "description_clean"] as const;

export type ImprovementContext = {
  /** A run already succeeded in the current cadence window (this week, or the last 2 or 4 weeks). */
  alreadyThisPeriod: boolean;
  /** Items already waiting for the owner's OK. */
  waiting: number;
  /** Ids of the score checks that currently fail. */
  failing: ReadonlySet<string>;
  openDescription: boolean;
  openAttributes: boolean;
  /** A description proposal was dismissed in the last 30 days, or approved in the last 90. */
  descriptionBlocked: boolean;
  /** The same for an attributes proposal: a "no" sticks for 30 days, a "yes" rests for 90. */
  attributesBlocked: boolean;
  /** A services proposal is already waiting or on its way (only one at a time). */
  openServices: boolean;
  /** The same rest periods for a services proposal. */
  servicesBlocked: boolean;
  /**
   * Kinds FoundNearBy has NEVER prepared for this business (no proposal of that kind in any status). Such a gap is
   * prepared at once, without waiting for the next weekly slot: an owner who connects Google with no services should
   * find the prepared services in "Ready for your OK" after the first check, not a week later. Optional: absent means
   * every kind has been prepared before.
   */
  neverPrepared?: Partial<Record<keyof ImprovementPlan, boolean>>;
};

export type ImprovementPlan = { description: boolean; attributes: boolean; services: boolean };

/** How long a dismissed proposal of one kind is left alone. */
export const DISMISSED_REST_DAYS = 30;
/** How long an approved proposal of one kind rests before another is prepared. */
export const APPROVED_REST_DAYS = 90;

/**
 * What to prepare this week. Pure: one open proposal per kind, nothing new while the list is
 * full, nothing twice in a cycle, and a kind the owner dismissed or just approved is left alone
 * (the owner said "not now", or it is already done). A missing description is not handled here:
 * the daily check drafts it.
 */
export function decideImprovements(context: ImprovementContext): ImprovementPlan {
  // A full list always waits. A kind never prepared before skips the weekly slot (and only that), so a gap found at
  // the first check is prepared at once; a kind already prepared once keeps to the cadence.
  if (context.waiting >= BACKPRESSURE) return { description: false, attributes: false, services: false };
  const due = (kind: keyof ImprovementPlan): boolean => !context.alreadyThisPeriod || context.neverPrepared?.[kind] === true;
  const weakDescription =
    !context.failing.has("description_exists") && WEAK_DESCRIPTION_CHECKS.some((id) => context.failing.has(id));
  return {
    description: due("description") && weakDescription && !context.openDescription && !context.descriptionBlocked,
    attributes: due("attributes") && context.failing.has("attributes") && !context.openAttributes && !context.attributesBlocked,
    // The "list at least five services" check fails: offer Google's list for the category (the owner ticks).
    services: due("services") && context.failing.has("services") && !context.openServices && !context.servicesBlocked,
  };
}

/** Turn vetted attribute suggestions into the change the approval screen understands. */
export function suggestionsToChanges(suggestions: readonly AttributeSuggestion[]): AttributeChange[] {
  return suggestions.map((s): AttributeChange => {
    if (s.valueType === "BOOL") return { kind: "bool", id: s.id, value: true };
    if (s.valueType === "ENUM") return { kind: "enum", id: s.id, choice: s.choices[0] };
    return { kind: "multi", id: s.id, choices: s.choices };
  });
}
