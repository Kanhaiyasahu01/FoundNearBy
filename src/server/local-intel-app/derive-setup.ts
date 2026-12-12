import { RADIUS_PRESETS_M, type AreaType, type Limits } from "@/server/local-intel";
import { LANGUAGE_OPTIONS, type SetupValue } from "@/server/local-intel-app/setup-model";

/**
 * What the AI agent works out for itself, with no form: where to search from, in which language and for which words, all taken
 * from real data (the connected Google listing and the business's own category and city). Nothing is guessed: if a needed
 * fact is missing the answer says which, and the agent does not set the business up.
 */

/** How many keywords the agent tracks on its own. Kept small so the monthly cost stays well inside the cap. */
export const AUTO_KEYWORD_COUNT = 3;

/** The area the agent uses until it can tell a village from a city centre. */
export const AUTO_AREA: AreaType = "city";

const MAX_KEYWORD_CHARS = 80;

/** What Google says about the listing, as the setup needs it. Any fact can be missing. */
export type GoogleFacts = {
  readonly placeId: string | null;
  readonly latlng: { readonly lat: number; readonly lng: number } | null;
  /** Google's language, which may carry a region ("en-GB"). */
  readonly languageCode: string | null;
  /** The address's country as a region code ("IN"). */
  readonly regionCode: string | null;
};

/** Why the agent could not set a business up on its own. */
export type DeriveFailure = "no_place_id" | "no_coordinates" | "no_language" | "language_not_supported" | "no_country" | "no_category";

/** The result: a complete setup, or the first missing fact in plain words. */
export type DeriveResult = { readonly ok: true; readonly value: SetupValue } | { readonly ok: false; readonly reason: DeriveFailure; readonly message: string };

/** The main language of Google's code ("en-GB" gives "en"), if it is one the module offers; otherwise null. */
export function primaryLanguage(code: string | null | undefined): string | null {
  const primary = code?.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  return LANGUAGE_OPTIONS.some((l) => l.code === primary) ? primary : null;
}

/**
 * Keywords built only from the business's own category and city, never invented: "<category> near me", "<category> in <city>"
 * and "<category>". Empty without a category. Lower case, de-duplicated, at most `max`.
 */
export function deriveKeywords(params: { category: string | null | undefined; city: string | null | undefined; max: number }): string[] {
  const category = params.category?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";
  if (category === "") return [];
  const city = params.city?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";
  const candidates = [`${category} near me`, ...(city === "" ? [] : [`${category} in ${city}`]), category];
  const unique = [...new Set(candidates)].filter((k) => k.length <= MAX_KEYWORD_CHARS);
  return unique.slice(0, Math.max(0, params.max));
}

/** Works out the whole setup from Google's facts and the business's own category and city, or says what is missing. */
export function deriveSetup(params: {
  google: GoogleFacts;
  category: string | null | undefined;
  city: string | null | undefined;
  limits: Limits;
}): DeriveResult {
  const { google, limits } = params;
  if (google.placeId === null || google.placeId.trim() === "") {
    return { ok: false, reason: "no_place_id", message: "Google did not give this listing's place ID." };
  }
  if (google.latlng === null) {
    return { ok: false, reason: "no_coordinates", message: "Google did not give this listing's map location." };
  }
  if (!google.languageCode?.trim()) {
    return { ok: false, reason: "no_language", message: "Google did not say which language this listing uses." };
  }
  const languageCode = primaryLanguage(google.languageCode);
  if (languageCode === null) {
    return { ok: false, reason: "language_not_supported", message: `Map ranking is not available yet for the language "${google.languageCode}".` };
  }
  const countryIso = google.regionCode?.trim().toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(countryIso)) {
    return { ok: false, reason: "no_country", message: "Google did not give this listing's country." };
  }
  const keywords = deriveKeywords({ category: params.category, city: params.city, max: Math.min(AUTO_KEYWORD_COUNT, limits.keywordsPerSubject) });
  if (keywords.length === 0) {
    return { ok: false, reason: "no_category", message: "This business has no category to build keywords from." };
  }
  return {
    ok: true,
    value: {
      placeId: google.placeId.trim(),
      lat: google.latlng.lat,
      lng: google.latlng.lng,
      countryIso,
      languageCode,
      keywords,
      gridSize: limits.gridSize,
      radiusM: Math.min(RADIUS_PRESETS_M[AUTO_AREA], limits.maxRadiusM),
    },
  };
}
