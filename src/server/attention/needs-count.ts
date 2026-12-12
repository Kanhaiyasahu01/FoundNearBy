import type { AttentionItem } from "@/server/attention/feed";

/** Rows that are approvals: they are listed (and counted) in "Ready for your OK", not in "Needs you". */
const APPROVAL_KINDS: readonly AttentionItem["kind"][] = ["awaiting_approval", "low_star_review"];

/** The "Needs you" rows Home shows: everything in the feed that is not an approval. Pure. */
export function needsYouRows(items: readonly AttentionItem[]): AttentionItem[] {
  return items.filter((item) => !APPROVAL_KINDS.includes(item.kind));
}

/**
 * How many things wait for the owner right now: the prepared items to approve plus the other rows (failed sends,
 * verification, changes made on Google, enquiries, a photo, a review to ask for). Each thing is counted once.
 * The number is what the Home headline says, so it must equal what the two cards below it list.
 */
export function countNeedsYou(readyTotal: number, items: readonly AttentionItem[]): number {
  return readyTotal + needsYouRows(items).length;
}
