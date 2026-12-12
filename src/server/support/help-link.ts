const HELP_MESSAGE = "Hi FoundNearBy, I need help setting up my business.";

/**
 * WhatsApp deep link for the "Help me set up" button, or null when no support
 * number is configured (the button is then hidden rather than pointing nowhere).
 * Only a fixed message is sent: no owner data is put in the URL. The number is
 * digits-only so a bad env value cannot inject anything into the link.
 */
export function getHelpWhatsappUrl(
  env: Record<string, string | undefined> = process.env
): string | null {
  const digits = env.HELP_WHATSAPP_NUMBER?.replace(/\D/g, "") ?? "";
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(HELP_MESSAGE)}`;
}
