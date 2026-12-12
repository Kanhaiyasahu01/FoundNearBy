import "server-only";

import { z } from "zod";
import type { BusinessSnapshot } from "@/server/business/access";
import { checkDraftedDescription } from "@/server/guardrails/drafted-description";
import { guardrailPackFor, packPromptNotes } from "@/server/guardrails";
import { LlmLimitError, LlmNotConfiguredError } from "@/server/llm/errors";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";
import {
  GBP_MAX_NEW_SERVICES_PER_WRITE,
  GBP_SERVICE_DESCRIPTION_MAX,
} from "@/server/channels/gbp/types";

/** Longest slice of the owner's own profile text given to the AI as context. */
const CONTEXT_MAX = 400;

const draftSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        description: z.string().max(1000),
      })
    )
    .max(GBP_MAX_NEW_SERVICES_PER_WRITE),
});

const draftJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "description"],
        properties: {
          name: { type: "string", description: "The service name, exactly as given" },
          description: {
            type: "string",
            description: `One plain sentence about what the service is, under ${GBP_SERVICE_DESCRIPTION_MAX} characters`,
          },
        },
      },
    },
  },
} as const;

export type ServiceDraftResult =
  | {
      status: "ok";
      /** Service name (as asked) to its checked description. */
      drafts: ReadonlyMap<string, string>;
      /** Names the AI skipped or whose draft failed the checks; the owner writes these. */
      failed: readonly string[];
    }
  | { status: "off" }
  | { status: "error" };

/**
 * GBP Agent: draft one short description per service, in ONE call. It is given
 * only facts the owner already entered (business name, category, city, the
 * service names, a slice of their own description), never reviews or scraped
 * text, and is told to state no price, discount, award or guarantee. Every
 * draft is then checked by `checkDraftedDescription` (which is stricter than for
 * owner-typed text); a draft that fails is dropped and counted, never shown. This
 * only returns text: callers put it in front of the owner, who edits and approves.
 */
export async function draftServiceDescriptions(input: {
  business: BusinessSnapshot;
  names: readonly string[];
}): Promise<ServiceDraftResult> {
  const { business } = input;
  const names = [...new Set(input.names.map((n) => n.trim()).filter(Boolean))].slice(
    0,
    GBP_MAX_NEW_SERVICES_PER_WRITE
  );
  if (names.length === 0) return { status: "ok", drafts: new Map(), failed: [] };

  const pack = guardrailPackFor(business.category);
  let items;
  try {
    const result = await generateStructured({
      businessId: business.id,
      kind: AGENT_KIND.GBP_SERVICE_DESCRIPTIONS,
      schemaName: "service_descriptions",
      jsonSchema: draftJsonSchema,
      schema: draftSchema,
      summary: `Draft ${names.length} service description(s) for ${business.name}`,
      system: [
        "You write one short description per service for a Google Business Profile of an Indian local business.",
        "Use only the facts given. Describe what the service is in one plain sentence.",
        "Never state a price, a discount, a percentage, a year, an award, a certification, a ranking or a guarantee.",
        "Never use the words best, leading, certified, expert or guaranteed.",
        "No links, phone numbers, emails or hashtags.",
        `Keep each description under ${GBP_SERVICE_DESCRIPTION_MAX} characters.`,
        "Return every service name exactly as given.",
        ...packPromptNotes(pack, "post"),
      ].join(" "),
      user: [
        `Business name: ${business.name}`,
        `Category: ${business.category}`,
        `City: ${business.location?.city ?? "unknown"}`,
        business.description
          ? `About the business (owner's words): ${business.description.slice(0, CONTEXT_MAX)}`
          : null,
        `Services to describe:\n${names.map((n) => `- ${n}`).join("\n")}`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
    });
    items = result.data.items;
  } catch (error) {
    if (error instanceof LlmNotConfiguredError) return { status: "off" };
    // The day's AI calls are used up: an expected, quiet failure (the owner can write them by hand).
    if (error instanceof LlmLimitError) return { status: "error" };
    console.error("service description draft failed", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return { status: "error" };
  }

  const wanted = new Map(names.map((n) => [n.toLowerCase(), n]));
  const drafts = new Map<string, string>();
  for (const item of items) {
    // Only names that were asked for; the AI cannot add services.
    const asked = wanted.get(item.name.trim().toLowerCase());
    if (!asked || drafts.has(asked)) continue;
    const checked = checkDraftedDescription(item.description, pack);
    if (checked.ok && checked.text) drafts.set(asked, checked.text);
  }
  const failed = names.filter((n) => !drafts.has(n));
  return { status: "ok", drafts, failed };
}
