import { z } from "zod";

/**
 * What to do with a new review at each star rating (ADR 0029):
 * - `AI_AUTO`: the AI drafts and, for 4-5 stars, it is sent without a tap.
 * - `AI_APPROVAL`: the AI drafts and the owner approves. The default.
 * - `TEMPLATE`: the owner's own saved reply. Sent without a tap for 4-5 stars;
 *   for 1-3 stars it is a draft the owner approves.
 * - `IGNORE`: no draft at all. Only for 4-5 stars, so a negative review always
 *   raises a card.
 */
export const REPLY_MODES = ["AI_AUTO", "AI_APPROVAL", "TEMPLATE", "IGNORE"] as const;
export type ReplyMode = (typeof REPLY_MODES)[number];

/** The five star ratings a rule can be set for. */
export const STARS = [1, 2, 3, 4, 5] as const;
export type Star = (typeof STARS)[number];

/**
 * Lowest rating that may be sent without a tap or ignored. 1-3 star and unrated
 * reviews always wait for the owner (ADR 0027): there is no opt-in.
 */
export const AUTO_MIN_STARS = 4;

/** Longest tone note, a single line of style hints for the AI. */
export const TONE_MAX = 200;

export type StarRule = {
  mode: ReplyMode;
  /** Reply template for `TEMPLATE`; null otherwise. */
  templateId: string | null;
  /** Style hints for the AI (for example "warm, short, sign off with Team Sharma"). */
  tone: string | null;
};

export type ReviewReplyRules = {
  stars: Record<Star, StarRule>;
  /** When the owner last saved the rules; null while they are only derived. */
  updatedAt: Date | null;
};

const DEFAULT_RULE: StarRule = { mode: "AI_APPROVAL", templateId: null, tone: null };

function defaultStars(autoHigh: boolean): Record<Star, StarRule> {
  const high: StarRule = { ...DEFAULT_RULE, mode: autoHigh ? "AI_AUTO" : "AI_APPROVAL" };
  return { 1: DEFAULT_RULE, 2: DEFAULT_RULE, 3: DEFAULT_RULE, 4: high, 5: high };
}

const storedRuleSchema = z.object({
  mode: z.enum(REPLY_MODES),
  templateId: z.string().trim().min(1).max(64).nullish(),
  tone: z.string().nullish(),
});

const storedRulesSchema = z.object({
  updatedAt: z.string().datetime(),
  stars: z.record(z.string(), storedRuleSchema),
});

/** A tone note as one trimmed line, or null when blank. */
function cleanTone(raw: string | null | undefined): string | null {
  const line = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, TONE_MAX);
  return line.length > 0 ? line : null;
}

/** Make a stored (or owner-submitted) rule safe for its rating. */
function coerceRule(star: Star, rule: z.infer<typeof storedRuleSchema>): StarRule {
  let mode: ReplyMode = rule.mode;
  const templateId = rule.templateId ?? null;
  // Low ratings never auto-send and are never ignored (ADR 0027, ADR 0029).
  if (star < AUTO_MIN_STARS && (mode === "AI_AUTO" || mode === "IGNORE")) {
    mode = "AI_APPROVAL";
  }
  // A template rule with no template has nothing to send: ask the owner instead.
  if (mode === "TEMPLATE" && !templateId) mode = "AI_APPROVAL";
  return {
    mode,
    templateId: mode === "TEMPLATE" ? templateId : null,
    tone: cleanTone(rule.tone),
  };
}

/**
 * Read the per-star rules. With nothing saved (or something unreadable) they are
 * derived from today's setting, so behaviour is exactly as before: 4-5 stars
 * automatic when the old review autopilot switch is on, everything else needs the
 * owner. Anything stored is coerced so no rule can break the 1-3 star limits.
 */
export function parseReviewReplyRules(
  raw: unknown,
  legacyAutoOn: boolean
): ReviewReplyRules {
  const parsed = storedRulesSchema.safeParse(raw);
  if (!parsed.success) {
    return { stars: defaultStars(legacyAutoOn), updatedAt: null };
  }
  const stars = {} as Record<Star, StarRule>;
  for (const star of STARS) {
    const stored = parsed.data.stars[String(star)];
    stars[star] = stored ? coerceRule(star, stored) : DEFAULT_RULE;
  }
  return { stars, updatedAt: new Date(parsed.data.updatedAt) };
}

/** What to store when the owner saves the rules (coerced the same way as when reading). */
export function buildStoredRules(
  input: Partial<Record<Star, Partial<StarRule>>>,
  now: Date
): { updatedAt: string; stars: Record<string, StarRule> } {
  const stars: Record<string, StarRule> = {};
  for (const star of STARS) {
    const given = input[star];
    stars[String(star)] = coerceRule(star, {
      mode: given?.mode ?? "AI_APPROVAL",
      templateId: given?.templateId ?? null,
      tone: given?.tone ?? null,
    });
  }
  return { updatedAt: now.toISOString(), stars };
}

/**
 * Home's "Review replies" switch: on means 4 and 5 star replies are sent without a tap, off means the
 * owner approves them. Lower ratings and tone notes stay as they are; a template that already sends is kept.
 */
export function withHighStarsAuto(rules: ReviewReplyRules, on: boolean, now: Date): ReturnType<typeof buildStoredRules> {
  const next = (star: 4 | 5): StarRule => {
    const rule = rules.stars[star];
    if (!on) return { ...rule, mode: "AI_APPROVAL" };
    return sendsWithoutTap(rule, star) ? rule : { ...rule, mode: "AI_AUTO" };
  };
  return buildStoredRules({ ...rules.stars, 4: next(4), 5: next(5) }, now);
}

/** The rule for a rating. An unrated or odd rating gets the safe default (owner approves). */
export function ruleForStars(
  rules: ReviewReplyRules,
  stars: number | null | undefined
): StarRule {
  if (stars == null || !Number.isInteger(stars) || stars < 1 || stars > 5) {
    return DEFAULT_RULE;
  }
  return rules.stars[stars as Star];
}

/** True when a reply at this rating may be sent without the owner's tap. */
export function sendsWithoutTap(rule: StarRule, stars: number | null | undefined): boolean {
  if (stars == null || !Number.isInteger(stars) || stars < AUTO_MIN_STARS) return false;
  return rule.mode === "AI_AUTO" || rule.mode === "TEMPLATE";
}

/** Where a reply's text came from. A stub (the AI was off or failed) is never auto-sent. */
export type ReplySource = "ai" | "template" | "stub";

/**
 * The text source of a stored reply. Older actions have no `replySource`, so an
 * agent draft counts as AI and anything else as a stub, never as the owner's template.
 */
export function replySourceOf(payload: {
  replySource?: ReplySource;
  proposedBy: "agent" | "owner";
}): ReplySource {
  return payload.replySource ?? (payload.proposedBy === "agent" ? "ai" : "stub");
}

/** Whether the text came from the source the rule promises (AI draft for AI_AUTO, the template for TEMPLATE). */
export function sourceMatchesRule(rule: StarRule, source: ReplySource): boolean {
  if (rule.mode === "AI_AUTO") return source === "ai";
  if (rule.mode === "TEMPLATE") return source === "template";
  return false;
}
