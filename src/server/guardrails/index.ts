/**
 * Deterministic reply (and later post) text checks before any Google write.
 * No Prisma, React, or network — call sites re-check at approve and apply.
 */
export {
  assertReplyPassed,
  formatReplyGuardrailError,
  ReplyGuardrailBlockedError,
  runReplyGuardrails,
  type ReplyGuardrailPassed,
} from "@/server/guardrails/reply";
export { guardrailPackFor, packPromptNotes } from "@/server/guardrails/packs";
export type {
  GuardrailPack,
  GuardrailSubject,
  GuardrailSeverity,
  GuardrailViolation,
  ReplyGuardrailInput,
  ReplyGuardrailResult,
} from "@/server/guardrails/types";
