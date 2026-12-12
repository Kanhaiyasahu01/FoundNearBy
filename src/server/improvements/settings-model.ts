import { z } from "zod";

/** How often FoundNearBy prepares profile improvements. */
export const IMPROVEMENT_CADENCES = ["weekly", "biweekly", "monthly"] as const;
export type ImprovementCadence = (typeof IMPROVEMENT_CADENCES)[number];

/** Owner-facing labels (also used by the settings form). */
export const IMPROVEMENT_CADENCE_LABEL: Record<ImprovementCadence, string> = {
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every month",
};

/** Whole weeks one cadence spans (a month is four weeks, so the plan stays on week boundaries). */
const CADENCE_WEEKS: Record<ImprovementCadence, number> = { weekly: 1, biweekly: 2, monthly: 4 };

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const configSchema = z.object({
  enabled: z.boolean().default(false),
  cadence: z.enum(IMPROVEMENT_CADENCES).default("weekly"),
  /** Rewrite a weak description for the owner's approval. */
  description: z.boolean().default(true),
  /** Propose attributes the owner's own text supports. */
  attributes: z.boolean().default(true),
  /** Offer the services Google lists for the category, for the owner to tick (default on; older saved settings read it on). */
  services: z.boolean().default(true),
});

export type ProfileImprovementsConfig = z.infer<typeof configSchema>;

/** Off until the owner turns it on. */
export const DEFAULT_PROFILE_IMPROVEMENTS: ProfileImprovementsConfig = configSchema.parse({});

/** Stored JSON to a complete config. Anything unreadable is the defaults (off), never half-on. */
export function parseProfileImprovements(raw: unknown): ProfileImprovementsConfig {
  const parsed = configSchema.safeParse(raw);
  return parsed.success ? parsed.data : { ...DEFAULT_PROFILE_IMPROVEMENTS };
}

/** Read the settings form. Unknown values are rejected, not coerced. */
export function parseProfileImprovementsForm(
  formData: FormData
): { ok: true; config: ProfileImprovementsConfig } | { ok: false; error: string } {
  const parsed = configSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    cadence: formData.get("cadence"),
    description: formData.get("description") === "on",
    attributes: formData.get("attributes") === "on",
    services: formData.get("services") === "on",
  });
  if (!parsed.success) return { ok: false, error: "Check the profile improvement settings and try again" };
  if (parsed.data.enabled && !parsed.data.description && !parsed.data.attributes && !parsed.data.services) {
    return { ok: false, error: "Pick at least one thing to improve" };
  }
  return { ok: true, config: parsed.data };
}

/**
 * The start of the window a finished run counts for: the start of this week for "weekly", of last
 * week for "every 2 weeks", of three weeks ago for "every month". A run inside the window means
 * this cycle is done. Pure.
 */
export function runWindowStart(weekStart: Date, cadence: ImprovementCadence): Date {
  return new Date(weekStart.getTime() - (CADENCE_WEEKS[cadence] - 1) * WEEK_MS);
}
