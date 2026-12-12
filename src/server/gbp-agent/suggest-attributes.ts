import "server-only";

import { z } from "zod";
import type { RawAttributeSuggestion } from "@/server/actions/attribute-suggest";
import { MAX_ATTRIBUTE_SUGGESTIONS } from "@/server/actions/attribute-suggest";
import type { GbpAttributeMeta } from "@/server/channels/gbp/types";
import { LlmLimitError, LlmNotConfiguredError } from "@/server/llm/errors";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";

/** Longest slice of the owner's own description given to the AI. */
const DESCRIPTION_MAX = 600;
/** Most service names given to the AI. */
const SERVICES_MAX = 30;

const answerSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().max(200),
        choices: z.array(z.string().max(200)).max(40),
        evidence: z.string().max(400),
      })
    )
    .max(MAX_ATTRIBUTE_SUGGESTIONS * 3),
});

const answerJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "choices", "evidence"],
        properties: {
          id: { type: "string", description: "The attribute id, exactly as listed" },
          choices: {
            type: "array",
            items: { type: "string" },
            description: 'For a yes/no attribute: ["yes"]. Otherwise the listed choice value(s).',
          },
          evidence: {
            type: "string",
            description: "A short quote copied word for word from the business text that supports it",
          },
        },
      },
    },
  },
} as const;

export type AttributeSuggestResult =
  | { status: "ok"; items: RawAttributeSuggestion[] }
  | { status: "off" }
  | { status: "error" };

/** One candidate as the AI sees it: id, name, and its choices. */
function describeCandidate(meta: GbpAttributeMeta): string {
  if (meta.valueType === "BOOL") return `- ${meta.id} | ${meta.displayName} | yes/no`;
  const options = meta.options.map((o) => `${o.value} (${o.displayName})`).join("; ");
  return `- ${meta.id} | ${meta.displayName} | ${meta.valueType === "ENUM" ? "pick one" : "pick any"}: ${options}`;
}

/**
 * GBP Agent: from the owner's OWN profile text, say which Google attributes it
 * clearly supports. It is told to answer only attributes in the list, only
 * positively (never "no"), and to quote the text that supports each one. The
 * caller then checks every answer (`vetSuggestions`: quote really present, answer
 * fits, owner-only attributes dropped) and only fills the owner's card with the
 * survivors; nothing is saved or sent here (profile changes always wait for the
 * owner, ADR 0027).
 */
export async function suggestAttributeAnswers(input: {
  businessId: string;
  businessName: string;
  category: string;
  description: string | null;
  services: readonly { name: string }[];
  candidates: readonly GbpAttributeMeta[];
}): Promise<AttributeSuggestResult> {
  try {
    const result = await generateStructured({
      businessId: input.businessId,
      kind: AGENT_KIND.GBP_ATTRIBUTE_SUGGESTIONS,
      schemaName: "attribute_suggestions",
      jsonSchema: answerJsonSchema,
      schema: answerSchema,
      summary: `Suggest attributes for ${input.businessName}`,
      system: [
        "You help an Indian local business fill in Google Business Profile attributes.",
        "You get the owner's own text about the business and a list of attributes.",
        "Answer ONLY attributes that the text clearly and directly states. Never guess or infer from the business type.",
        'Answer only positively: "yes" for a yes/no attribute, or the listed choice value(s). Never answer "no" and never pick a choice that says no or none.',
        "Use attribute ids and choice values exactly as listed. Do not invent any.",
        "For each answer, copy a short quote (a few words) from the owner's text, word for word, that supports it.",
        "If the text does not clearly support an attribute, leave it out. Returning an empty list is correct when nothing is clear.",
        `Return at most ${MAX_ATTRIBUTE_SUGGESTIONS} answers.`,
      ].join(" "),
      user: [
        `Business name: ${input.businessName}`,
        `Category: ${input.category}`,
        input.description
          ? `Owner's description: ${input.description.slice(0, DESCRIPTION_MAX)}`
          : null,
        input.services.length > 0
          ? `Owner's services: ${input.services
              .slice(0, SERVICES_MAX)
              .map((s) => s.name)
              .join(", ")}`
          : null,
        `Attributes you may answer:\n${input.candidates.map(describeCandidate).join("\n")}`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
    });
    return { status: "ok", items: result.data.items };
  } catch (error) {
    if (error instanceof LlmNotConfiguredError) return { status: "off" };
    // The day's AI calls are used up: an expected, quiet failure.
    if (error instanceof LlmLimitError) return { status: "error" };
    console.error("attribute suggestions failed", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return { status: "error" };
  }
}
