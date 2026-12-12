import { checkPackRules } from "@/server/guardrails/packs";
import { hasPlaceholder } from "@/server/guardrails/placeholders";
import { REVIEW_REPLY_MAX } from "@/server/reputation/payload";
import type {
  ReplyGuardrailInput,
  ReplyGuardrailResult,
  GuardrailViolation,
} from "@/server/guardrails/types";

const REPLY_PASSED = Symbol("ReplyGuardrailPassed");

/**
 * Proof that `text` passed `runReplyGuardrails` with no blocks. Only
 * `assertReplyPassed` constructs this; Google reply sends must require it.
 */
export type ReplyGuardrailPassed = {
  readonly [REPLY_PASSED]: true;
  readonly text: string;
  readonly result: ReplyGuardrailResult;
};

/** Google reply soft cap as UTF-8 bytes (same order as character max for ASCII). */
const REPLY_MAX_BYTES = REVIEW_REPLY_MAX;

const issued = new WeakMap<ReplyGuardrailResult, string>();

const EMAIL_RE =
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const URL_RE =
  /(?:https?:\/\/|www\.)[^\s]+|(?:[a-z0-9-]+\.)+(?:com|net|org|in|io|co|uk|ai)\b/i;
const HASHTAG_RE = /(^|\s)#[\p{L}\p{N}_]+/u;
const OFFER_RE =
  /\b(?:\d+\s*%\s*off|coupon|promo\s*code|discount|limited\s*time\s*offer|buy\s*one\s*get\s*one)\b/i;

const DUPLICATE_WINDOW = 30;

function normalizeReply(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function checkRules(input: ReplyGuardrailInput): GuardrailViolation[] {
  const violations: GuardrailViolation[] = [];
  const text = input.text;
  const trimmed = text.trim();

  if (!trimmed) {
    violations.push({
      ruleId: "reply.empty",
      severity: "block",
      message: "Write a reply before sending.",
    });
    return violations;
  }

  const bytes = new TextEncoder().encode(trimmed).length;
  if (bytes > REPLY_MAX_BYTES) {
    violations.push({
      ruleId: "reply.length",
      severity: "block",
      message: `Keep the reply under ${REPLY_MAX_BYTES} characters.`,
    });
  }

  if (hasPlaceholder(trimmed)) {
    violations.push({
      ruleId: "reply.placeholder",
      severity: "block",
      message: "Fill in or remove the text in brackets before sending.",
    });
  }

  if (URL_RE.test(trimmed)) {
    violations.push({
      ruleId: "reply.url",
      severity: "block",
      message: "Links are not allowed in review replies.",
    });
  }

  if (EMAIL_RE.test(trimmed)) {
    violations.push({
      ruleId: "reply.email",
      severity: "block",
      message: "Email addresses are not allowed in review replies.",
    });
  }

  if (HASHTAG_RE.test(trimmed)) {
    violations.push({
      ruleId: "reply.hashtag",
      severity: "block",
      message: "Hashtags are not allowed in review replies.",
    });
  }

  if (input.subject !== "offer" && OFFER_RE.test(trimmed)) {
    violations.push({
      ruleId: "reply.offer",
      severity: "block",
      message: "Promotions and discounts are not allowed in review replies.",
    });
  }

  violations.push(
    ...checkPackRules({
      text: trimmed,
      pack: input.pack,
      subject: input.subject ?? "reply",
      reviewerName: input.reviewerName,
    })
  );

  const recent = input.recentReplyBodies?.slice(0, DUPLICATE_WINDOW) ?? [];
  const norm = normalizeReply(trimmed);
  if (recent.some((body) => normalizeReply(body) === norm)) {
    violations.push({
      ruleId: "reply.duplicate",
      severity: "block",
      message: "This matches a recent reply — write something more specific.",
    });
  }

  return violations;
}

/**
 * Run FoundNearBy reply rules. Pure: same input → same result. `ok` is false
 * when any violation has severity `block`.
 */
export function runReplyGuardrails(
  input: ReplyGuardrailInput
): ReplyGuardrailResult {
  const violations = Object.freeze(checkRules(input));
  const result: ReplyGuardrailResult = Object.freeze({
    ok: !violations.some((v) => v.severity === "block"),
    violations,
  });
  issued.set(result, input.text);
  return result;
}

/** Thrown when `assertReplyPassed` is given a failing guardrail result. */
export class ReplyGuardrailBlockedError extends Error {
  constructor(public readonly result: ReplyGuardrailResult) {
    const ids = result.violations.map((v) => v.ruleId).join(", ");
    super(`Reply blocked by guardrails: ${ids}`);
    this.name = "ReplyGuardrailBlockedError";
  }
}

/**
 * Bind a successful guardrail result to exact `text`. Throws if the result was
 * not issued for this text or if it failed.
 */
export function assertReplyPassed(
  result: ReplyGuardrailResult,
  text: string
): ReplyGuardrailPassed {
  if (issued.get(result) !== text) {
    throw new Error("Guardrail result does not match this reply text");
  }
  if (!result.ok) throw new ReplyGuardrailBlockedError(result);
  return {
    [REPLY_PASSED]: true,
    text,
    result,
  };
}

/** Owner-facing one-line summary of block findings. */
export function formatReplyGuardrailError(
  result: ReplyGuardrailResult
): string {
  const blocks = result.violations.filter((v) => v.severity === "block");
  if (blocks.length === 0) return "This reply cannot be sent.";
  return blocks.map((v) => v.message).join(" ");
}
