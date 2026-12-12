import "server-only";

import { z } from "zod";
import { MAX_SUPPORTED_SERVICES, type ServiceAnswer } from "@/server/actions/service-suggest";
import { LlmLimitError, LlmNotConfiguredError } from "@/server/llm/errors";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";

/** Longest slice of the owner's own text given to the AI. */
const TEXT_MAX = 1200;

const answerSchema = z.object({
  items: z
    .array(z.object({ name: z.string().max(200), evidence: z.string().max(400) }))
    .max(MAX_SUPPORTED_SERVICES * 3),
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
        required: ["name", "evidence"],
        properties: {
          name: { type: "string", description: "The service name, exactly as listed" },
          evidence: {
            type: "string",
            description: "A short quote (a few words) copied word for word from the owner's text that says the business offers it",
          },
        },
      },
    },
  },
} as const;

export type ServiceAnswersResult =
  | { status: "ok"; items: ServiceAnswer[] }
  | { status: "off" }
  | { status: "error" };

/**
 * GBP Agent: from the owner's OWN text, say which of the services Google lists for the category the text clearly says
 * the business offers. It may answer only names from the list, and must quote the words that say so; the caller checks
 * every name and every quote (`vetServiceAnswers`) and throws away what does not hold. It guesses nothing from the
 * business type: an empty answer is correct when the text does not say. Nothing is saved or sent here (ADR 0027).
 */
export async function suggestServiceAnswers(input: {
  businessId: string;
  businessName: string;
  category: string;
  ownerText: string;
  candidates: readonly string[];
}): Promise<ServiceAnswersResult> {
  try {
    const result = await generateStructured({
      businessId: input.businessId,
      kind: AGENT_KIND.GBP_SERVICE_SUGGESTIONS,
      schemaName: "service_suggestions",
      jsonSchema: answerJsonSchema,
      schema: answerSchema,
      summary: `Suggest services for ${input.businessName}`,
      system: [
        "You help an Indian local business list its services on Google.",
        "You get the owner's own text about the business and a list of services Google offers for the category.",
        "Answer ONLY services that the text clearly and directly says the business offers. Never guess or infer from the business type.",
        "Use service names exactly as listed. Do not invent any.",
        "For each answer, copy a short quote (a few words) from the owner's text, word for word, that says it.",
        "If the text does not clearly say a service is offered, leave it out. Returning an empty list is correct when nothing is clear.",
        `Return at most ${MAX_SUPPORTED_SERVICES} answers.`,
      ].join(" "),
      user: [
        `Business name: ${input.businessName}`,
        `Category: ${input.category}`,
        `Owner's text: ${input.ownerText.slice(0, TEXT_MAX)}`,
        `Services you may answer:\n${input.candidates.map((name) => `- ${name}`).join("\n")}`,
      ].join("\n"),
    });
    return { status: "ok", items: result.data.items };
  } catch (error) {
    if (error instanceof LlmNotConfiguredError) return { status: "off" };
    // The day's AI calls are used up: an expected, quiet failure (the list is still offered, unticked).
    if (error instanceof LlmLimitError) return { status: "error" };
    console.error("service suggestions failed", { error: error instanceof Error ? error.name : "UnknownError" });
    return { status: "error" };
  }
}
