/**
 * Digits-only international number for wa.me (no plus). Returns null when the
 * stored value is empty or not a plausible E.164.
 */
export function waMeDigits(phoneE164: string | null | undefined): string | null {
  if (!phoneE164) return null;
  const digits = phoneE164.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/**
 * Customer-facing WhatsApp deep link. Host is fixed to wa.me; text is encoded.
 * Null when the business has no WhatsApp number on file.
 */
export function customerWhatsAppUrl(
  whatsappE164: string | null | undefined,
  businessName: string
): string | null {
  const digits = waMeDigits(whatsappE164);
  if (!digits) return null;
  const text = `Hi ${businessName}, I'd like to know more`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * Owner tap-to-reply link to the customer's phone with a short greeting.
 */
export function ownerReplyWhatsAppUrl(
  customerPhoneE164: string,
  customerName: string,
  businessName: string
): string | null {
  const digits = waMeDigits(customerPhoneE164);
  if (!digits) return null;
  const text = `Hi ${customerName}, thanks for contacting ${businessName}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
