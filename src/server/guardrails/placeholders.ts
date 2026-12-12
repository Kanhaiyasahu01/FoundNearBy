/** Fill-in-the-blank text a model leaves behind, such as "[Phone Number]". Pure: no I/O. */

const PLACEHOLDER_RE = /\[[^\]\n]{1,40}\]|\{\{?[^}\n]{1,40}\}?\}|<\s*(?:your|insert|phone|business|name)[^>\n]{0,30}>/i;

/** True when the text still holds a blank to fill in. */
export function hasPlaceholder(text: string): boolean {
  return PLACEHOLDER_RE.test(text);
}

/** Drop the sentences that still hold a blank. Returns the text unchanged when nothing would be left. */
export function withoutPlaceholderSentences(text: string): string {
  if (!hasPlaceholder(text)) return text;
  const kept = text
    .split(/(?<=[.!?।])\s+/)
    .filter((sentence) => !hasPlaceholder(sentence))
    .join(" ")
    .trim();
  return kept || text;
}
