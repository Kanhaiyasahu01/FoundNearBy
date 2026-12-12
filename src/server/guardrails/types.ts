/** Severity for reply guardrail findings. Version one uses block only. */
export type GuardrailSeverity = "block";

/** One finding against reply text. */
export type GuardrailViolation = {
  ruleId: string;
  severity: GuardrailSeverity;
  message: string;
};

/** Result of running FoundNearBy reply rules (deterministic, no I/O). */
export type ReplyGuardrailResult = {
  ok: boolean;
  violations: readonly GuardrailViolation[];
};

/**
 * Extra rule set chosen from the business category (`guardrailPackFor`).
 * `general` adds nothing; the others add privacy and claim rules for
 * professions where a public reply or post can expose a person or overpromise.
 */
export type GuardrailPack = "general" | "healthcare" | "legal";

/**
 * What the text is: a review reply, a Google post, or the text of an OFFER
 * post (the one place promotion wording is the point; every other rule still
 * applies, and pack rules treat it as a post).
 */
export type GuardrailSubject = "reply" | "post" | "offer";

/** Input for `runReplyGuardrails`. */
export type ReplyGuardrailInput = {
  text: string;
  /** Required so a call site cannot silently skip the category rules. */
  pack: GuardrailPack;
  /** Defaults to `reply`. Posts skip rules that only make sense for replies. */
  subject?: GuardrailSubject;
  /** Reviewer display name, so packs can stop a reply from naming them. */
  reviewerName?: string | null;
  /** Newest-first bodies already published (duplicate check window). */
  recentReplyBodies?: readonly string[];
};
