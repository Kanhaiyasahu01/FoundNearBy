import { runReplyGuardrails, type GuardrailPack } from "@/server/guardrails";
import { LOCAL_POST_SUMMARY_MAX } from "@/server/posts/payload";

/** Target length asked of the model: short enough to read on a phone. */
export const DRAFT_POST_TARGET_CHARS = 450;
/** Hard cap on one AI-written post (well under Google's limit). */
export const DRAFT_POST_MAX_CHARS = Math.min(900, LOCAL_POST_SUMMARY_MAX);
/** Longest owner idea we forward to the model. */
export const DRAFT_BRIEF_MAX_CHARS = 300;
/** AI drafting calls per business per rolling day (cost and fairness cap). */
export const DRAFT_RUNS_PER_DAY = 10;

/** Collapse whitespace and case so near-identical posts compare equal. */
function fingerprint(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Turn raw model output into the posts we are willing to save as drafts.
 * Pure: drops blanks, over-long text, exact/near duplicates (a series must vary)
 * and anything the deterministic guardrails block, then keeps at most `count`.
 * Never repairs text (no truncation), so what the owner sees is what the model
 * wrote. The caller decides what to do when fewer than `count` survive.
 */
export function selectDraftPosts(
  texts: readonly string[],
  count: number,
  pack: GuardrailPack
): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of texts) {
    if (kept.length >= count) break;
    const text = raw.trim();
    if (!text || text.length > DRAFT_POST_MAX_CHARS) continue;
    const key = fingerprint(text);
    if (!key || seen.has(key)) continue;
    if (!runReplyGuardrails({ text, pack, subject: "post" }).ok) continue;
    seen.add(key);
    kept.push(text);
  }
  return kept;
}

/** Trim and bound the owner's optional idea before it reaches a prompt. */
export function normalizeDraftBrief(raw: FormDataEntryValue | null): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\s+/g, " ").trim().slice(0, DRAFT_BRIEF_MAX_CHARS);
  return text.length > 0 ? text : null;
}
