/**
 * Pure helpers for the "ask a customer for a review" message: the wording, the phone number, and
 * the WhatsApp and SMS links. No Prisma, so the client form can use them too.
 *
 * Google's rules shape the wording: it asks everyone the same way, never offers anything in return
 * and never asks only happy customers (no review gating or incentives).
 */

/** The languages the ready message comes in. */
export const ASK_LANGUAGES = ["en", "hi"] as const;
export type AskLanguage = (typeof ASK_LANGUAGES)[number];

/** What the owner sees for each language. */
export const ASK_LANGUAGE_LABEL: Record<AskLanguage, string> = { en: "English", hi: "हिंदी" };

/** Longest business or customer name kept in a message. */
const NAME_MAX = 60;

function cleanName(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

/**
 * The message the owner sends. The customer's name is optional; the link is the review link the
 * owner already shares. Pure.
 */
export function buildAskMessage(input: {
  businessName: string;
  customerName?: string | null;
  link: string;
  language: AskLanguage;
}): string {
  const business = cleanName(input.businessName);
  const customer = cleanName(input.customerName);
  if (input.language === "hi") {
    const greeting = customer ? `नमस्ते ${customer}` : "नमस्ते";
    return `${greeting}, ${business} आने के लिए धन्यवाद। अगर आपके पास एक मिनट हो तो कृपया Google पर हमारे बारे में अपनी राय लिखें: ${input.link}`;
  }
  const greeting = customer ? `Hi ${customer}` : "Hi";
  return `${greeting}, thank you for visiting ${business}. If you have a minute, please share your experience on Google: ${input.link}`;
}

/**
 * A phone number as digits with the country code, ready for a WhatsApp or SMS link, or null when it
 * does not look like a number. A 10-digit number is taken as Indian (+91); a leading 0 is dropped;
 * anything else needs its own country code (8 to 15 digits). Pure.
 */
export function normalizePhoneForLink(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 0) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return null;
}

/** A WhatsApp link with the message filled in. With no number the owner picks the contact in WhatsApp. */
export function whatsappLink(phone: string | null, message: string): string {
  const text = encodeURIComponent(message);
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

/** An SMS link with the message filled in; needs a number. */
export function smsLink(phone: string, message: string): string {
  return `sms:+${phone}?body=${encodeURIComponent(message)}`;
}
