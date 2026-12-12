import "server-only";

import { z } from "zod";
import type { BusinessSnapshot } from "@/server/business/access";
import { guardrailPackFor, packPromptNotes } from "@/server/guardrails";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";
import {
  DRAFT_POST_MAX_CHARS,
  DRAFT_POST_TARGET_CHARS,
} from "@/server/posts/draft-model";
import { POST_SERIES_MAX } from "@/server/posts/recurrence";

const draftSchema = z.object({
  posts: z.array(z.string().min(1)).min(1).max(POST_SERIES_MAX),
});

const draftJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["posts"],
  properties: {
    posts: {
      type: "array",
      description: "One Google post text per requested post",
      items: { type: "string" },
    },
  },
} as const;

/**
 * Post Agent: write `count` Google local posts from canonical business facts
 * (and an optional owner idea). Output is a proposal only — the job stores each
 * as an AWAITING_APPROVAL action; nothing is sent without the owner.
 * Throws the gateway's `Llm*` errors; callers decide retry vs give up.
 */
export async function draftPostTexts(input: {
  business: BusinessSnapshot;
  count: number;
  brief: string | null;
}): Promise<string[]> {
  const { business, count, brief } = input;
  const services =
    business.services.map((s) => s.name).join(", ") || "not listed";
  const city = business.location?.city ?? "unknown";

  const result = await generateStructured({
    businessId: business.id,
    kind: AGENT_KIND.GBP_POST_DRAFTS,
    schemaName: "local_posts",
    jsonSchema: draftJsonSchema,
    schema: draftSchema,
    summary: `Draft ${count} Google post${count === 1 ? "" : "s"} for ${business.name}`,
    system: [
      "You write Google Business Profile posts for an Indian local business.",
      "Use only the business facts and owner idea provided.",
      "Never invent prices, discounts, offers, dates, awards, credentials, or medical claims.",
      "No hashtags, no promo codes, no phone numbers, no links.",
      "Warm, plain English, 2 to 4 short sentences, one clear idea per post.",
      count > 1
        ? "Each post must cover a different angle (for example a service, a customer benefit, the neighbourhood, a seasonal reminder) and must not repeat wording."
        : "",
      `Aim for about ${DRAFT_POST_TARGET_CHARS} characters; never exceed ${DRAFT_POST_MAX_CHARS}.`,
      `Return exactly ${count} post${count === 1 ? "" : "s"}.`,
      ...packPromptNotes(guardrailPackFor(business.category), "post"),
    ]
      .filter(Boolean)
      .join(" "),
    user: [
      `Business name: ${business.name}`,
      `Category: ${business.category}`,
      `City: ${city}`,
      `Type: ${business.type}`,
      `Services: ${services}`,
      brief ? `Owner idea: ${brief}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  });

  return result.data.posts;
}
