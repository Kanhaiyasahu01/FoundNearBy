/** Longest return path accepted from a form. */
const MAX_NEXT_LENGTH = 200;

/**
 * Where to send the owner after a one-tap action: only an in-app path, never
 * another site. A value must be a string that starts with exactly one `/` (so
 * `//evil.example` and `https://...` are refused), has no backslash or control
 * character (browsers treat `/\evil.example` like `//evil.example`), and is
 * short. Anything else returns `fallback`.
 */
export function safeNextPath(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  if (raw.length === 0 || raw.length > MAX_NEXT_LENGTH) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return fallback;
  return raw;
}
