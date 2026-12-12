import "server-only";

import { packPromptNotes } from "@/server/guardrails";
import type { GuardrailPack } from "@/server/guardrails/types";
import { readOpenRouterConfig } from "@/server/llm/config";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";
import { checkedContent, siteContentSchema, templateContent, type ContentFacts, type SiteContent } from "@/server/sites/model";

/** OpenRouter's free router: it picks a free model that is available. Pin one with `SITE_MODEL`. */
const DEFAULT_SITE_MODEL = "openrouter/free";

/** Write the site's words with a free model. Only public business facts are sent. Any failure gives the plain words. */
export async function writeSiteContent(businessId: string, facts: ContentFacts, pack: GuardrailPack): Promise<{ content: SiteContent; byAi: boolean }> {
  const config = readOpenRouterConfig();
  if (!config) return { content: templateContent(facts), byAi: false };
  const text = { type: "string" };
  try {
    const { data } = await generateStructured(
      {
        businessId,
        kind: AGENT_KIND.SITE_CONTENT,
        model: process.env.SITE_MODEL?.trim() || DEFAULT_SITE_MODEL,
        system: [
          "You write the words for a small local business's one-page website. Plain, warm, specific to the category.",
          "headline: at most 8 words. subheadline: one sentence. about: 2 or 3 sentences.",
          "services: one entry for each given service, same name, with a one-sentence description. Add no other service.",
          "Invent no facts: no numbers, years, prices, awards, staff, or words such as best, top or leading.",
          ...packPromptNotes(pack, "post"),
        ].join("\n"),
        user: JSON.stringify(facts),
        schemaName: "site_content",
        jsonSchema: {
          type: "object",
          additionalProperties: false,
          required: ["headline", "subheadline", "about", "services"],
          properties: {
            headline: text,
            subheadline: text,
            about: text,
            services: {
              type: "array",
              items: { type: "object", additionalProperties: false, required: ["name", "description"], properties: { name: text, description: text } },
            },
          },
        },
        schema: siteContentSchema,
        summary: "website content",
      },
      { config: { ...config, timeoutMs: 30_000 } }
    );
    return { content: checkedContent(data, facts, pack), byAi: true };
  } catch (error) {
    console.warn("site: model unavailable, using the plain words", { error: error instanceof Error ? error.name : "unknown" });
    return { content: templateContent(facts), byAi: false };
  }
}
