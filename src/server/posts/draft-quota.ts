import "server-only";

import { prisma } from "@/lib/prisma";
import { AGENT_KIND } from "@/server/llm/kinds";
import { DRAFT_RUNS_PER_DAY } from "@/server/posts/draft-model";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether this business may start another AI post drafting run. One COUNT over
 * the indexed `(businessId, startedAt)` runs of the last 24 hours, so a single
 * tenant cannot burn the shared model budget.
 */
export async function canDraftPostsWithAi(
  businessId: string,
  now = new Date()
): Promise<boolean> {
  const used = await prisma.agentRun.count({
    where: {
      businessId,
      kind: AGENT_KIND.GBP_POST_DRAFTS,
      startedAt: { gte: new Date(now.getTime() - DAY_MS) },
    },
  });
  return used < DRAFT_RUNS_PER_DAY;
}
