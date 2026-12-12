/**
 * Stable key so the same phone cannot create two leads for one business on the
 * same UTC day. Double taps and retries hit this key (unique in Postgres).
 */
export function leadDedupeKey(
  businessId: string,
  phoneE164: string,
  now = new Date()
): string {
  const day = now.toISOString().slice(0, 10);
  return `${businessId}:${phoneE164}:${day}`;
}

/** Cap on a lead's combined message after same-day follow-ups are merged. */
export const LEAD_THREAD_MAX = 1500;

/**
 * Merge a same-day follow-up into the stored message. Repeats of text already
 * present are ignored; the result is bounded so a spammer cannot grow a row.
 */
export function mergeLeadMessage(
  existing: string | null,
  incoming: string
): string {
  if (!existing) return incoming.slice(0, LEAD_THREAD_MAX);
  if (existing.includes(incoming)) return existing;
  return `${existing}\n—\n${incoming}`.slice(0, LEAD_THREAD_MAX);
}
