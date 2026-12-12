/**
 * What sits behind the heat map's pins. The pins are always drawn at their real positions; only the background changes, and it
 * is chosen here, in one place, so a different provider later is a setting (or one new `kind`), never a screen rewrite.
 *
 * - `tiles`: standard map pictures the browser fetches straight from a provider you pay and name in `LOCAL_INTEL_MAP_TILE_URL`.
 *   Nothing is fetched from a public free server. A key inside the address is visible in the page, so restrict it to your own
 *   domain at the provider. Wins over everything else when set.
 * - `image`: a picture of the area that we drew ourselves from open map data (see `basemap.ts`), stored once and served as one
 *   plain image. It is chosen per scan, not here: `resolveMapBase` never returns it, the loaders do, when the picture exists.
 * - `plain` (the default, and the fallback when a picture does not exist yet): a map-style background drawn on the spot, with the
 *   business named, the area name, distance rings, a compass and a scale. It needs nothing, costs nothing and cannot fail. It
 *   has no roads or places and says so ("Schematic view").
 *
 * The view the pins and any background share is fixed in one place (`HEAT_MAP_VIEW` in the module's core), so no kind has its
 * own zoom.
 */
export type TileMap = {
  readonly kind: "tiles";
  /** The address template, with `{z}`, `{x}` and `{y}`. */
  readonly urlTemplate: string;
  /** Credit that must be shown on the map. */
  readonly attribution: string;
  /** Where the credit links to (each provider has its own page). */
  readonly attributionUrl: string;
};

/** A stored picture of the area, served from our own route. The credit must be shown wherever it is shown. */
export type ImageMap = {
  readonly kind: "image";
  readonly src: string;
  readonly attribution: string;
  readonly attributionUrl: string;
};

/** The plain schematic background: it draws nothing from outside and needs no setting. */
export type PlainMap = { readonly kind: "plain" };

/** What sits behind the pins. */
export type MapBase = TileMap | ImageMap | PlainMap;

/** The page the default credit links to, used when a provider's own credit page is not given. */
export const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";
const DEFAULT_ATTRIBUTION = "© OpenStreetMap contributors";

/**
 * True for an https address with a real host name and the three placeholders after it (in the path or query, never in the
 * host). The host must be a name with a dot, so a bare number or an address like `https://{z}{x}{y}` is refused.
 */
function isValidTemplate(url: string): boolean {
  if (!url.startsWith("https://")) return false;
  if (!url.includes("{z}") || !url.includes("{x}") || !url.includes("{y}")) return false;
  const afterScheme = url.slice("https://".length);
  const hostEnd = afterScheme.search(/[/?#]/);
  const authority = hostEnd === -1 ? afterScheme : afterScheme.slice(0, hostEnd);
  if (authority === "" || authority.includes("{") || authority.includes("@")) return false;
  try {
    const parsed = new URL(url.replace("{z}", "1").replace("{x}", "1").replace("{y}", "1"));
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(parsed.hostname) && !/^[\d.]+$/.test(parsed.hostname);
  } catch {
    return false;
  }
}

/** A plain https address, or null. Anything else (a script address, plain http) can never reach a link on the page. */
function validHttpsUrl(value: string | undefined): string | null {
  const text = value?.trim() ?? "";
  if (!text.startsWith("https://")) return null;
  try {
    return new URL(text).protocol === "https:" ? text : null;
  } catch {
    return null;
  }
}

/**
 * The background to use. A valid `LOCAL_INTEL_MAP_TILE_URL` gives tiles, credited with `LOCAL_INTEL_MAP_ATTRIBUTION` (default
 * "© OpenStreetMap contributors", the data most providers draw on) linking to `LOCAL_INTEL_MAP_ATTRIBUTION_URL` (default the
 * OpenStreetMap copyright page). Anything else, including `off`, an unset or an invalid address, gives the plain background, in
 * testing and in production alike: no map is ever fetched from a public server on our own. It never returns nothing: the screen
 * always shows the pins.
 */
export function resolveMapBase(env: Record<string, string | undefined>): MapBase {
  const custom = env.LOCAL_INTEL_MAP_TILE_URL?.trim() ?? "";
  if (custom !== "" && custom.toLowerCase() !== "off" && isValidTemplate(custom)) {
    return {
      kind: "tiles",
      urlTemplate: custom,
      attribution: env.LOCAL_INTEL_MAP_ATTRIBUTION?.trim() || DEFAULT_ATTRIBUTION,
      attributionUrl: validHttpsUrl(env.LOCAL_INTEL_MAP_ATTRIBUTION_URL) ?? OSM_COPYRIGHT_URL,
    };
  }
  return { kind: "plain" };
}
