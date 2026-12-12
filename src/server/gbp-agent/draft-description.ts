import "server-only";

import { z } from "zod";
import type { BusinessSnapshot } from "@/server/business/access";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";
import { LlmLimitError, LlmNotConfiguredError } from "@/server/llm/errors";

const DESCRIPTION_MAX = 600;

const draftSchema = z.object({
  description: z.string().min(40).max(DESCRIPTION_MAX),
});

const draftJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["description"],
  properties: {
    description: {
      type: "string",
      description: `A Google Business Profile description under ${DESCRIPTION_MAX} characters`,
    },
  },
} as const;

/**
 * GBP Agent: draft a listing description from canonical facts only. Still a
 * proposal — callers open an Action for owner approval. Returns null when the
 * LLM is off or the call fails (never invent silently).
 */
export async function draftProfileDescription(
  business: BusinessSnapshot
): Promise<string | null> {
  const services =
    business.services.map((s) => s.name).join(", ") || "not listed";
  const city = business.location?.city ?? "unknown";

  try {
    const result = await generateStructured({
      businessId: business.id,
      kind: AGENT_KIND.GBP_PROFILE_DESCRIPTION,
      schemaName: "profile_description",
      jsonSchema: draftJsonSchema,
      schema: draftSchema,
      summary: `Draft GBP description for ${business.name}`,
      system: [
        "You write Google Business Profile descriptions for Indian local businesses.",
        "Use only the business facts provided. Do not invent awards, prices, or claims.",
        "Warm, clear English. One short paragraph. No hashtags.",
        "Say what the business is and the area it serves. Never include links, phone numbers, prices, discounts or promotional wording.",
        "If an existing description is given, rewrite it to be clearer and more complete and keep every true fact in it.",
        `Aim for 450 to ${DESCRIPTION_MAX} characters, never more.`,
      ].join(" "),
      user: [
        `Business name: ${business.name}`,
        `Category: ${business.category}`,
        `City: ${city}`,
        business.location?.locality ? `Area: ${business.location.locality}` : null,
        `Type: ${business.type}`,
        `Services: ${services}`,
        business.description?.trim() ? `Existing description: ${business.description.trim()}` : null,
        business.website ? `Website: ${business.website}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    });
    return result.data.description.trim();
  } catch (error) {
    // Not configured and "daily limit used up" are expected, quiet outcomes (the caller keeps what it has).
    if (!(error instanceof LlmNotConfiguredError || error instanceof LlmLimitError)) {
      console.error("gbp description draft failed", {
        error: error instanceof Error ? error.name : "UnknownError",
      });
    }
    return null;
  }
}
