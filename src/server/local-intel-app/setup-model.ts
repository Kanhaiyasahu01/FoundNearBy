import { RADIUS_PRESETS_M, type AreaType, type DistanceUnit, type Limits } from "@/server/local-intel";

/**
 * The Maps ranking setup form, in pure code: what an owner types is parsed and checked here, so the server action stays a
 * thin wrapper. Nothing is defaulted that could be wrong for the business: country and language must be chosen (rule 42),
 * and the map location must be given.
 */

/** Languages offered on the form. The owner must choose one; none is preselected. */
export const LANGUAGE_OPTIONS = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt", label: "Portuguese" },
  { code: "ar", label: "Arabic" },
] as const;

/** The area kinds on the form, in the order shown. */
export const AREA_TYPES: readonly AreaType[] = ["dense_city", "city", "rural"];

/** The label for each area kind. */
export const AREA_LABEL: Record<AreaType, string> = {
  dense_city: "Busy city centre",
  city: "Town or city",
  rural: "Village or countryside",
};

/** Countries whose people measure distance in miles on a screen. Display only: distances are stored in metres. */
const MILE_COUNTRIES: ReadonlySet<string> = new Set(["US", "GB", "LR", "MM"]);

/** Kilometres or miles for a country, for showing a radius. */
export function distanceUnitForCountry(countryIso: string): DistanceUnit {
  return MILE_COUNTRIES.has(countryIso.toUpperCase()) ? "mi" : "km";
}

/** The day of the month an owner picks for the monthly scan, read from a form: a whole number from 1 to 28, else a plain reason. */
export function parseReportDay(raw: unknown): { ok: true; day: number } | { ok: false; error: string } {
  const text = typeof raw === "string" ? raw.trim() : "";
  const day = /^\d{1,2}$/.test(text) ? Number(text) : Number.NaN;
  if (!Number.isInteger(day) || day < 1 || day > 28) return { ok: false, error: "Choose a day of the month from 1 to 28." };
  return { ok: true, day };
}

/** "1st", "2nd", "3rd", "4th", "11th", "21st": a day of the month as people say it. */
export function ordinalDay(day: number): string {
  const lastTwo = day % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${day}th`;
  const suffix = ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th";
  return `${day}${suffix}`;
}

const MAX_KEYWORD_CHARS = 80;
const MAX_LAT = 85;
const MAX_LNG = 180;
const PLACE_ID = /^[A-Za-z0-9_-]{10,}$/;

/**
 * The place a text points at: two numbers as Google Maps copies them ("28.6139, 77.2090"), or a Google Maps link that carries
 * them (`.../@28.6139,77.2090,17z` or `...!3d28.6139!4d77.2090`). Null if the text is neither, or the numbers are out of range.
 * A short link (maps.app.goo.gl) carries no numbers and is not followed.
 */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const trimmed = text.trim();
  const fromLink =
    trimmed.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/) ?? trimmed.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  const match = fromLink ?? trimmed.match(/^(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (match === null) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > MAX_LAT || Math.abs(lng) > MAX_LNG) return null;
  return { lat, lng };
}

/** One keyword per line (or comma), trimmed, de-duplicated ignoring case, empty ones dropped. */
export function parseKeywords(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[\n,]/)) {
    const keyword = part.trim().replace(/\s+/g, " ");
    if (keyword === "" || seen.has(keyword.toLowerCase())) continue;
    seen.add(keyword.toLowerCase());
    out.push(keyword);
  }
  return out;
}

/** What the setup form saves. */
export type SetupValue = {
  placeId: string;
  lat: number;
  lng: number;
  countryIso: string;
  languageCode: string;
  keywords: string[];
  gridSize: number;
  radiusM: number;
};

/** The parse result: a value, or one sentence saying what to fix. */
export type SetupParse = { ok: true; value: SetupValue } | { ok: false; error: string };

const field = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * Reads and checks the setup form against the limits that apply. Returns the first problem as a plain sentence. The
 * grid size must be odd and inside the limit, the radius one of the area presets (never larger than the limit), and the
 * keyword count inside the limit.
 */
export function parseSetupForm(form: FormData, limits: Limits): SetupParse {
  const placeId = field(form, "placeId").trim();
  if (!PLACE_ID.test(placeId)) return { ok: false, error: "Enter the Google place ID of this business (it looks like ChIJ…)." };

  const point = parseLatLng(field(form, "latlng"));
  if (point === null) return { ok: false, error: "Enter the map location as two numbers, like 28.6139, 77.2090 (copy it from Google Maps)." };

  const countryIso = field(form, "country").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(countryIso)) return { ok: false, error: "Enter the two-letter country code, like IN or US." };

  const languageCode = field(form, "language").trim().toLowerCase();
  if (!LANGUAGE_OPTIONS.some((l) => l.code === languageCode)) return { ok: false, error: "Choose the language customers search in." };

  const keywords = parseKeywords(field(form, "keywords"));
  if (keywords.length === 0) return { ok: false, error: "Add at least one keyword, such as 'pharmacy near me'." };
  if (keywords.length > limits.keywordsPerSubject) {
    return { ok: false, error: `Your plan tracks up to ${limits.keywordsPerSubject} keywords.` };
  }
  if (keywords.some((k) => k.length > MAX_KEYWORD_CHARS)) {
    return { ok: false, error: `Each keyword must be ${MAX_KEYWORD_CHARS} characters or fewer.` };
  }

  const gridSize = Number(field(form, "gridSize"));
  if (!Number.isInteger(gridSize) || gridSize < 3 || gridSize % 2 === 0 || gridSize > limits.gridSize) {
    return { ok: false, error: `Choose an odd grid size from 3 to ${limits.gridSize}.` };
  }

  const area = field(form, "area") as AreaType;
  if (!AREA_TYPES.includes(area)) return { ok: false, error: "Choose the kind of area." };
  const radiusM = Math.min(RADIUS_PRESETS_M[area], limits.maxRadiusM);

  return { ok: true, value: { placeId, ...point, countryIso, languageCode, keywords, gridSize, radiusM } };
}

/** The area kind whose radius is closest to a stored radius, so the form can show the current choice. */
export function areaForRadius(radiusM: number): AreaType {
  return AREA_TYPES.reduce((best, area) =>
    Math.abs(RADIUS_PRESETS_M[area] - radiusM) < Math.abs(RADIUS_PRESETS_M[best] - radiusM) ? area : best,
  );
}
