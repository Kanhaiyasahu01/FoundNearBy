import "server-only";

import {
  hoursAnswerJsonSchema,
  hoursAnswerSchema,
  hoursFromAnswer,
  type HoursFromWords,
} from "@/server/business/hours-from-words";
import { LlmLimitError, LlmNotConfiguredError } from "@/server/llm/errors";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";

/** Longest text taken from the owner; hours never need more. */
export const HOURS_TEXT_MAX = 400;

/**
 * GBP Agent: read the opening hours an owner typed in their own words into the weekly grid. The model is told to
 * restate only what the text says and to answer "unclear" rather than guess, and its answer is checked by
 * `hoursFromAnswer`. This returns hours for the editor to SHOW; nothing is saved or sent, and the owner still
 * reviews and approves the change.
 */
export async function parseHoursFromWords(businessId: string, rawText: string): Promise<HoursFromWords | { ok: false; error: string; off: true }> {
  const text = rawText.trim().slice(0, HOURS_TEXT_MAX);
  if (!text) return { ok: false, error: "Write your opening hours first, for example: Mon to Sat 9am to 9pm, Sunday closed." };

  try {
    const result = await generateStructured({
      businessId,
      kind: AGENT_KIND.GBP_HOURS_PARSE,
      schemaName: "opening_hours",
      jsonSchema: hoursAnswerJsonSchema,
      schema: hoursAnswerSchema,
      summary: "Read opening hours from the owner's words",
      system: [
        "You read the opening hours a shop owner typed, into one row per open day.",
        "Restate ONLY what the text says. Never add a day or a time the text does not give, and never guess.",
        "A day the text says is closed, or does not mention, gets no row.",
        "Use 24-hour HH:MM times (9pm is 21:00). Use 24:00 for a closing time of midnight.",
        "If the text does not say which days or what times, set unclear to true and return no rows.",
        "If a day has two sets of times, return two rows for that day exactly as written.",
      ].join(" "),
      user: `Owner's words: ${text}`,
    });
    return hoursFromAnswer(result.data);
  } catch (error) {
    if (error instanceof LlmNotConfiguredError) return { ok: false, error: "AI is not switched on here. Set the hours in the grid yourself.", off: true };
    if (error instanceof LlmLimitError) return { ok: false, error: "The AI limit for today is used up. Set the hours in the grid yourself.", off: true };
    console.error("hours parse failed", { error: error instanceof Error ? error.name : "UnknownError" });
    return { ok: false, error: "I could not read that just now. Try again, or set the hours in the grid yourself.", off: true };
  }
}
