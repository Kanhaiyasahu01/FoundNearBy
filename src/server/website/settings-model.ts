import { z } from "zod";

/** Days the agent waits after onboarding before it suggests building a website (the owner picks one). */
export const WEBSITE_DELAY_OPTIONS = [2, 3, 5] as const;
export type WebsiteDelayDays = (typeof WEBSITE_DELAY_OPTIONS)[number];

/** Three days: the Google profile work (description, services, first posts) settles first. */
export const DEFAULT_WEBSITE_DELAY_DAYS: WebsiteDelayDays = 3;

const configSchema = z.object({
  /** Suggest a website when the business has none. On for a new business: the suggestion still waits for the owner's OK. */
  enabled: z.boolean().default(true),
  delayDays: z
    .number()
    .refine((n): n is WebsiteDelayDays => (WEBSITE_DELAY_OPTIONS as readonly number[]).includes(n))
    .default(DEFAULT_WEBSITE_DELAY_DAYS),
});

export type WebsiteSuggestionsConfig = z.infer<typeof configSchema>;

/** What a business that never changed the setting gets: on, three days. */
export const DEFAULT_WEBSITE_SUGGESTIONS: WebsiteSuggestionsConfig = configSchema.parse({});

/** Stored JSON to a complete config. Null (never set) is the defaults; anything unreadable is the defaults too. */
export function parseWebsiteSuggestions(raw: unknown): WebsiteSuggestionsConfig {
  const parsed = configSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { ...DEFAULT_WEBSITE_SUGGESTIONS };
}

/** Read the settings form. An unknown wait is rejected, not coerced. */
export function parseWebsiteSuggestionsForm(
  formData: FormData
): { ok: true; config: WebsiteSuggestionsConfig } | { ok: false; error: string } {
  const parsed = configSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    delayDays: Number(formData.get("delayDays")),
  });
  if (!parsed.success) return { ok: false, error: "Pick 2, 3 or 5 days and try again" };
  return { ok: true, config: parsed.data };
}
