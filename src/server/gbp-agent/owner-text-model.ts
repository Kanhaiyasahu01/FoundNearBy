/**
 * Drafts of text the owner writes themselves (a reply template, a reply to an enquiry). Pure rules, no model call.
 * The AI result only FILLS a box the owner reads and edits; it is never sent or saved on its own. Each kind has its
 * own limits and checks, because a reply to a customer must not carry a link, a phone number, a price or a promise
 * the owner never made.
 */

/** The kinds of owner text the AI can draft; each has its own prompt and limit. */
export const OWNER_TEXT_KINDS =["reply_template", "enquiry_reply"] as const;
export type OwnerTextKind = (typeof OWNER_TEXT_KINDS)[number];

/** Longest text each kind may return. A review reply on Google is capped at 4096; templates stay short and reusable. */
export const OWNER_TEXT_MAX: Record<OwnerTextKind, number> = { reply_template: 400, enquiry_reply: 600 };

const URL_RE = /(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|in|io|co|ai)\b/i;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\s-]?){8,}/;
const PRICE_OR_PROMISE_RE = /(?:₹|rs\.?\s?\d|\bINR\b|\d+\s*%|\bfree\b|\bdiscount\b|\bguarantee[sd]?\b|\bbest\b|\bcheapest\b)/i;

/**
 * Whether a drafted text is fit to show: not empty, within its limit, and free of links, emails, phone numbers,
 * prices and promises. Returns the trimmed text, or null (the owner writes it by hand). Pure.
 */
export function vetOwnerText(kind: OwnerTextKind, raw: string): string | null {
  const text = raw.trim().replace(/\n{3,}/g, "\n\n");
  if (!text || text.length > OWNER_TEXT_MAX[kind]) return null;
  if (URL_RE.test(text) || EMAIL_RE.test(text) || PHONE_RE.test(text) || PRICE_OR_PROMISE_RE.test(text)) return null;
  return text;
}
