/**
 * Normalise an Indian-first phone number to E.164. Accepts "98765 43210",
 * "+91-98765-43210" or "09876543210"; other countries must start with "+".
 * Returns null (not a guess) when the input cannot be a real number.
 */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");

  if (hasPlus) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }

  // Indian mobile: 10 digits starting 6-9, optionally prefixed by 0 or 91.
  const national = digits.replace(/^(?:91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

/**
 * Normalise a website to an https URL. Owners often type "mysalon.in"; we
 * add the scheme but reject anything that is not plain http(s).
 */
export function normalizeWebsite(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const url = new URL(withScheme);
    const isHttp = url.protocol === "https:" || url.protocol === "http:";
    // Require a dot so "hello" is not accepted as a hostname.
    return isHttp && url.hostname.includes(".") ? url.toString() : null;
  } catch {
    return null;
  }
}
