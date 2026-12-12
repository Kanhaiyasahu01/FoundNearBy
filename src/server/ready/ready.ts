import "server-only";

import { countAwaitingApproval, listAwaitingActions } from "@/server/actions/store";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { buildReadyRows, nextReadyId, type ReadyRow } from "@/server/ready/ready-model";

/** What the Ready list needs: the rows in queue order and the true count. */
export type ReadyList = {
  rows: readonly ReadyRow[];
  /** The count the tab badges use (one indexed query), never the length of `rows`. */
  total: number;
};

/**
 * Everything waiting for the owner's OK, in queue order, with post times shown in the business's
 * own time zone (the autopilot's zone). Read-only and tenant-scoped.
 */
export async function loadReadyList(businessId: string): Promise<ReadyList> {
  const [views, total, autopilot] = await Promise.all([
    listAwaitingActions(businessId),
    countAwaitingApproval(businessId),
    loadPostAutopilot(businessId),
  ]);
  return { rows: buildReadyRows(views, autopilot.config.timeZone), total };
}

/**
 * The next waiting item after a decision, read FRESH from the database (autopilot may have added
 * or replaced drafts since the page was drawn). Null when nothing else is waiting.
 */
export async function loadNextReadyId(
  businessId: string,
  currentId: string,
  skipped: readonly string[]
): Promise<string | null> {
  const { rows } = await loadReadyList(businessId);
  return nextReadyId(rows, currentId, skipped);
}
