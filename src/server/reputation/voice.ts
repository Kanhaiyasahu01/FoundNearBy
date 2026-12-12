import { z } from "zod";
import { REVIEW_REPLY_MAX } from "@/server/reputation/payload";

/** Longest tone line, sign-off and words-to-use list the owner can save. */
export const VOICE_TONE_MAX = 200;
/** Longest sign-off line. */
export const VOICE_SIGN_OFF_MAX = 80;
/** Longest words-to-use list, as one comma separated line. */
export const VOICE_WORDS_MAX = 120;
/** At most this many words to use; the AI mentions at most one of them, and only in a 4-5 star reply. */
export const VOICE_WORDS_COUNT_MAX = 5;

/**
 * The owner's voice for every review reply, set once (the "brand voice"): how it should sound, how it
 * ends, and a few words that suit the business. Style only: the guardrails and the category rules
 * still win, and the AI never invents facts because of it.
 */
export type BrandVoice = {
  tone: string | null;
  signOff: string | null;
  /** A few plain words to use now and then ("fresh", "family-run"). Never promises ranking. */
  words: string[];
};

/** No voice set: replies sound as they always have. */
export const EMPTY_VOICE: BrandVoice = { tone: null, signOff: null, words: [] };

function oneLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const line = raw.replace(/\s+/g, " ").trim().slice(0, max);
  return line.length > 0 ? line : null;
}

/** A comma or line separated list as a short list of distinct words or short phrases. */
function cleanWords(raw: unknown): string[] {
  const text = Array.isArray(raw) ? raw.join(",") : typeof raw === "string" ? raw : "";
  const seen = new Set<string>();
  const words: string[] = [];
  for (const part of text.split(/[,\n;]/)) {
    const word = oneLine(part, 30);
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    words.push(word);
    if (words.length >= VOICE_WORDS_COUNT_MAX) break;
  }
  return words;
}

/** Make a saved or owner-submitted voice safe: one-line fields, bounded lengths, a short word list. */
export function cleanBrandVoice(input: { tone?: unknown; signOff?: unknown; words?: unknown }): BrandVoice {
  const words = cleanWords(input.words);
  // The list as a whole stays within its limit, so a stored voice is always small.
  while (words.join(", ").length > VOICE_WORDS_MAX) words.pop();
  return {
    tone: oneLine(input.tone, VOICE_TONE_MAX),
    signOff: oneLine(input.signOff, VOICE_SIGN_OFF_MAX),
    words,
  };
}

const storedVoiceSchema = z.object({
  tone: z.unknown().optional(),
  signOff: z.unknown().optional(),
  words: z.unknown().optional(),
});

/** Read what is stored in `Business.brandVoice`. Anything unreadable is "no voice set". */
export function parseBrandVoice(raw: unknown): BrandVoice {
  const parsed = storedVoiceSchema.safeParse(raw);
  return parsed.success ? cleanBrandVoice(parsed.data) : EMPTY_VOICE;
}

/** True when the owner has set nothing, so replies sound as they always have. */
export function isEmptyVoice(voice: BrandVoice): boolean {
  return !voice.tone && !voice.signOff && voice.words.length === 0;
}

/**
 * The words to offer the AI for a reply: only for a happy review (4-5 stars). An unhappy customer
 * is not a place to work in keywords.
 */
export function wordsForStars(voice: BrandVoice, stars: number | null | undefined): string[] {
  return stars != null && stars >= 4 ? voice.words : [];
}

/**
 * The reply ending with the owner's sign-off, added by us so it is exact every time. A sign-off the
 * AI already wrote is not repeated; the whole reply stays within Google's limit.
 */
export function applySignOff(reply: string, signOff: string | null, max: number = REVIEW_REPLY_MAX): string {
  const body = reply.trim();
  if (!signOff) return body.slice(0, max);
  const tail = body.slice(-signOff.length);
  if (tail.toLowerCase() === signOff.toLowerCase()) return body.slice(0, max);
  const room = max - signOff.length - 2;
  return `${body.slice(0, Math.max(room, 0)).trim()}\n\n${signOff}`;
}

/** The share of letters written in Devanagari (Hindi, Marathi), 0 to 1. A hint only: romanised Hindi is Latin script. */
export function devanagariShare(text: string): number {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return 0;
  const devanagari = letters.filter((ch) => /[ऀ-ॿ]/.test(ch)).length;
  return devanagari / letters.length;
}

/** Words of a reply as lowercase letters and digits, ready to compare. */
function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** A reply with the parts that are the same by design taken out: the sign-off and the reviewer's name. */
function comparable(text: string, signOff: string | null, reviewerName: string | null): string[] {
  let body = text;
  if (signOff) body = body.split(signOff).join(" ");
  let words = wordsOf(body);
  const names = new Set(wordsOf(reviewerName ?? ""));
  if (names.size > 0) words = words.filter((word) => !names.has(word));
  return words;
}

/** Replies shorter than this many words are too short to judge as copies ("Thank you!"). */
const MIN_WORDS = 6;
/** Two replies sharing this much of their word pairs read as the same reply. */
export const SIMILAR_AT = 0.5;

function pairs(words: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + 1 < words.length; i += 1) out.add(`${words[i]} ${words[i + 1]}`);
  return out;
}

/** How alike two replies are, 0 to 1 (shared word pairs over all word pairs). 0 when either is too short to judge. Pure. */
export function replySimilarity(
  a: string,
  b: string,
  options: { signOff?: string | null; reviewerNames?: readonly [string | null, string | null] } = {}
): number {
  const left = comparable(a, options.signOff ?? null, options.reviewerNames?.[0] ?? null);
  const right = comparable(b, options.signOff ?? null, options.reviewerNames?.[1] ?? null);
  if (left.length < MIN_WORDS || right.length < MIN_WORDS) return 0;
  const first = pairs(left);
  const second = pairs(right);
  let shared = 0;
  for (const pair of first) if (second.has(pair)) shared += 1;
  const total = first.size + second.size - shared;
  return total === 0 ? 0 : shared / total;
}

/** The earlier reply that `candidate` is too much like, or null. Pure. */
export function findTooSimilar(
  candidate: string,
  earlier: readonly string[],
  options: { signOff?: string | null; reviewerName?: string | null } = {}
): string | null {
  for (const other of earlier) {
    // The earlier reply's reviewer is unknown here; their name rarely appears in it, and it is only removed from the new one.
    const score = replySimilarity(candidate, other, {
      signOff: options.signOff,
      reviewerNames: [options.reviewerName ?? null, null],
    });
    if (score >= SIMILAR_AT) return other;
  }
  return null;
}
