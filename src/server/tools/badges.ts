import "server-only";

import { countAwaitingApproval, countAwaitingReviewReplies } from "@/server/actions/store";
import type { ToolBadgeKey } from "@/components/app/tools-catalog";

/** Counts shown on Tools tiles: what is waiting for the owner there. Two indexed counts. */
export async function loadToolBadges(businessId: string): Promise<Readonly<Record<ToolBadgeKey, number>>> {
  const [reviews, actions] = await Promise.all([countAwaitingReviewReplies(businessId), countAwaitingApproval(businessId)]);
  return { reviews, actions };
}
