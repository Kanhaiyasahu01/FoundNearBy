/**
 * The vocabulary every part of local-intel shares: the core, the ports and the stores.
 *
 * Rules (see `.cursor/rules/local-intel-provider-adapter.mdc`): no vendor field names, no host-app nouns, and no logic
 * here beyond closed lists. Geography is a plain point; the adapters translate it into whatever a vendor needs.
 */

/** Where a stored row came from. Sandbox and live rows are never compared, averaged or diffed together. */
export type DataSource = "sandbox" | "live";

/** A place on Earth in degrees. */
export type GeoPoint = { readonly lat: number; readonly lng: number };

/** One search position of a grid. Row 0 is the northern edge and column 0 the western edge. */
export type GridPoint = GeoPoint & { readonly row: number; readonly col: number };

/**
 * The AI assistants a check can ask. The list is closed so a typo cannot silently become a new assistant.
 * Whether one is priced or offered in a market is a different question, answered by prices and capabilities.
 */
export const AI_ASSISTANT_IDS = [
  "chatgpt",
  "gemini",
  "perplexity",
  "google_ai_overview",
  "grok",
  "llama",
  "claude",
] as const;

/** One of the assistants listed in {@link AI_ASSISTANT_IDS}. */
export type AiAssistantId = (typeof AI_ASSISTANT_IDS)[number];

/**
 * What happened at one grid point. Only "ok" points count towards averages. A point that is still pending, failed, or
 * not offered in this market is never the same thing as "the business was not found there".
 */
export type PointState = "ok" | "pending" | "failed" | "unavailable";

/** One business as a provider reports it in a Maps result list, already mapped to domain words. */
export type MapsResultItem = {
  /** Position in the result list, 1 is first. */
  readonly position: number;
  /** The Google place identifier. A result without one cannot be matched and is skipped, never guessed by name. */
  readonly placeId: string | null;
  readonly title: string | null;
  readonly address: string | null;
  readonly rating: number | null;
  readonly reviewCount: number | null;
  readonly category: string | null;
  readonly additionalCategories: readonly string[];
};

/** A business other than the subject seen at one grid point. */
export type Sighting = {
  readonly placeId: string;
  readonly rank: number;
  readonly title: string | null;
  readonly address: string | null;
  readonly rating: number | null;
  readonly reviewCount: number | null;
  readonly category: string | null;
  readonly additionalCategories: readonly string[];
};

/** The scored answer for one grid point. `rank` is null when the subject was not in the results it was looked for in. */
export type PointOutcome = {
  readonly state: PointState;
  readonly rank: number | null;
  readonly sightings: readonly Sighting[];
};
