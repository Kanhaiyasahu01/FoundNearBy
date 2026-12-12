/** Category searches one business may run per window. Typing is debounced in the browser; this is the backstop. */
export const CATEGORY_SEARCHES_PER_WINDOW = 30;
/** The window those searches are counted over. */
export const CATEGORY_SEARCH_WINDOW_MS = 60_000;

const hits = new Map<string, number[]>();

/**
 * Best-effort, per-process limit on live category searches (Google's quota is
 * per project, shared by every business). In memory on purpose: it only needs
 * to stop a runaway client, and a restart resetting it is harmless. Returns
 * whether this search may go ahead and records it when it may.
 */
export function allowCategorySearch(key: string, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter(
    (at) => now - at < CATEGORY_SEARCH_WINDOW_MS
  );
  if (recent.length >= CATEGORY_SEARCHES_PER_WINDOW) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  // Keep the map bounded: drop keys that have gone quiet.
  if (hits.size > 500) {
    for (const [k, times] of hits) {
      if (times.every((at) => now - at >= CATEGORY_SEARCH_WINDOW_MS)) hits.delete(k);
    }
  }
  return true;
}

/** Test helper: forget all recorded searches. */
export function resetCategorySearchLimit(): void {
  hits.clear();
}
