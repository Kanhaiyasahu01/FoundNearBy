import type {
  GuardrailPack,
  GuardrailSubject,
  GuardrailViolation,
} from "@/server/guardrails/types";

/**
 * Category rule packs: deterministic checks that depend on what kind of
 * business is speaking. Pure (no I/O) so they run identically at approve time,
 * at auto-approve and again just before send.
 *
 * These are conservative plain-pattern checks, not legal advice. Wording for
 * the legal pack in particular should be reviewed by a lawyer before launch.
 */

const HEALTHCARE_CATEGORY_RE =
  /\b(?:pharmac\w*|chemist|medical|medicine|clinic|hospital|doctor|dentist|dental|physio\w*|diagnostic\w*|patholog\w*|laborator\w*|ayurved\w*|homoeo\w*|homeo\w*|nursing|surgeon|physician|paediatric\w*|pediatric\w*|gynae\w*|gynec\w*|orthop\w*|dermat\w*|eye\s+care|healthcare|health\s+care|therap\w*|psycholog\w*|psychiat\w*|radiolog\w*|dietitian|nutritionist)\b/i;

const LEGAL_CATEGORY_RE =
  /\b(?:lawyer|attorney|advocate|law\s+firm|legal|notary|solicitor|barrister)\b/i;

/**
 * Pick the rule pack for a free-text business category (Google's category
 * names or the owner's own words). Unknown or missing means `general`, the
 * least restrictive pack, so a mislabelled category never blocks everything.
 */
export function guardrailPackFor(
  category: string | null | undefined
): GuardrailPack {
  if (!category) return "general";
  if (HEALTHCARE_CATEGORY_RE.test(category)) return "healthcare";
  if (LEGAL_CATEGORY_RE.test(category)) return "legal";
  return "general";
}

/** Confirms a care or client relationship (reply only). */
const HEALTH_RELATIONSHIP_RE =
  /\b(?:our\s+patient|as\s+a\s+patient|(?:your|ur)\s+(?:visit|appointment|consultation|treatment|surgery|procedure|diagnosis|prescriptions?|medications?|medicines?|therapy|tests?|reports?|operation|check-?up|admission|stay|doctor|surgeon)|you\s+(?:visited|came\s+in\s+for|were\s+treated|were\s+admitted|consulted)|we\s+(?:treated|operated|diagnosed|prescribed|admitted))\b/i;

/** Names a health condition, symptom or treatment (reply only). */
const HEALTH_CONDITION_RE =
  /\b(?:diabet\w*|cancer|tumou?rs?|hiv|aids|tuberculosis|tb|depress\w*|anxiety|pregnan\w*|covid\w*|asthma|hypertension|blood\s+pressure|thyroid|hepatitis|epilep\w*|stroke|heart\s+(?:attack|disease)|kidney|dialysis|infection|surgery|chemo\w*|radiation|diagnos\w*|symptoms?|illness|disease)\b/i;

/** Cure or guarantee claims about health outcomes (replies and posts). */
const HEALTH_CURE_RE =
  /\b(?:cures?|cured|curing|guarantee[ds]?\s+(?:cure|relief|results?|recovery)|100\s*%\s*(?:safe|cure|effective|guaranteed)|no\s+side[\s-]*effects?|miracle|permanent\s+(?:cure|solution|relief)|instant\s+(?:cure|relief))\b/i;

/** Confirms a client relationship or discusses their matter (reply only). */
const LEGAL_RELATIONSHIP_RE =
  /\b(?:our\s+client|as\s+(?:a|our)\s+client|(?:your|ur)\s+(?:case|matter|lawsuit|hearing|divorce|verdict|judg(?:e)?ment|petition|appeal|bail|trial|litigation|file)|we\s+(?:represented|handled|fought|won|defended))\b/i;

/** Promises or guarantees a legal outcome (replies and posts). */
const LEGAL_RESULT_RE =
  /\b(?:guarantee[ds]?\s+(?:win|success|results?|outcome|verdict)|100\s*%\s*(?:success|win|guaranteed)|(?:we|i)\s+(?:will|shall)\s+win|sure[\s-]*shot|assured\s+(?:results?|success|win)|win\s+rate)\b/i;

/**
 * Names Google shows for anonymous reviewers, plus filler words. Matching them
 * against reply text would block ordinary sentences ("user", "customer").
 */
const GENERIC_NAME_WORDS = new Set([
  "google",
  "user",
  "users",
  "customer",
  "customers",
  "guest",
  "anonymous",
  "local",
  "guide",
]);

/** Lowercase letter/number words of `text` (unicode aware, no regex escaping). */
function wordsOf(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** True when `reply` uses any real name part (3+ letters) of `reviewerName`. */
function namesReviewer(reply: string, reviewerName: string | null | undefined): boolean {
  if (!reviewerName) return false;
  const nameParts = wordsOf(reviewerName).filter(
    (w) => w.length >= 3 && !GENERIC_NAME_WORDS.has(w)
  );
  if (nameParts.length === 0) return false;
  const replyWords = new Set(wordsOf(reply));
  return nameParts.some((part) => replyWords.has(part));
}

function block(ruleId: string, message: string): GuardrailViolation {
  return { ruleId, severity: "block", message };
}

/**
 * Violations from the category pack for `text`. `general` returns none. Reply
 * only rules (relationship, condition, reviewer name) are skipped for posts,
 * where a health tip or service line is normal; claim rules apply to both.
 */
export function checkPackRules(input: {
  text: string;
  pack: GuardrailPack;
  subject: GuardrailSubject;
  reviewerName?: string | null;
}): GuardrailViolation[] {
  const { text, pack, subject } = input;
  const found: GuardrailViolation[] = [];
  const isReply = subject === "reply";

  if (pack === "healthcare") {
    if (isReply && HEALTH_RELATIONSHIP_RE.test(text)) {
      found.push(
        block(
          "healthcare.relationship",
          "Do not confirm a visit, treatment or prescription. Thank them in general terms."
        )
      );
    }
    if (isReply && HEALTH_CONDITION_RE.test(text)) {
      found.push(
        block(
          "healthcare.condition",
          "Do not mention a health condition, symptom or treatment in a public reply."
        )
      );
    }
    if (isReply && namesReviewer(text, input.reviewerName)) {
      found.push(
        block(
          "healthcare.reviewer-name",
          "Do not use the reviewer's name. Naming them confirms they were your patient or customer."
        )
      );
    }
    if (HEALTH_CURE_RE.test(text)) {
      found.push(
        block(
          "healthcare.cure-claim",
          "Avoid cure, miracle or no-side-effect claims about health outcomes."
        )
      );
    }
  }

  if (pack === "legal") {
    if (isReply && LEGAL_RELATIONSHIP_RE.test(text)) {
      found.push(
        block(
          "legal.relationship",
          "Do not confirm someone is your client or discuss their case."
        )
      );
    }
    if (isReply && namesReviewer(text, input.reviewerName)) {
      found.push(
        block(
          "legal.reviewer-name",
          "Do not use the reviewer's name. Naming them confirms they were your client."
        )
      );
    }
    if (LEGAL_RESULT_RE.test(text)) {
      found.push(
        block("legal.result-claim", "Do not promise or guarantee a legal outcome.")
      );
    }
  }

  return found;
}

/**
 * Plain-language instructions for the AI drafts so text is written inside the
 * pack's rules instead of being blocked afterwards. Empty for `general`.
 */
export function packPromptNotes(
  pack: GuardrailPack,
  subject: GuardrailSubject
): string[] {
  if (pack === "healthcare") {
    return subject === "reply"
      ? [
          "This is a healthcare business: never confirm the reviewer was a patient or customer, never use their name, and never mention a condition, symptom, treatment or prescription.",
          "Thank them in general terms and invite any concerns to be raised by phone.",
        ]
      : [
          "This is a healthcare business: never claim a cure, guaranteed result, miracle or no side effects.",
        ];
  }
  if (pack === "legal") {
    return subject === "reply"
      ? [
          "This is a legal practice: never confirm the reviewer was a client, never use their name, and never mention their case or outcome.",
          "Thank them in general terms.",
        ]
      : ["This is a legal practice: never promise or guarantee any legal outcome."];
  }
  return [];
}
