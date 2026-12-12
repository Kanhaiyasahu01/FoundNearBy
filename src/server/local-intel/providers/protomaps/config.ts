/** What the map-data setting says. Only an https address of a `.pmtiles` file is accepted. */
export type ProtomapsConfig = { readonly url: string };

/**
 * Reads `LOCAL_INTEL_BASEMAP_PMTILES_URL`: the https address of a single `.pmtiles` map file, in our own storage or on any host that
 * allows range requests. There is no default and no built-in address: unset, plain http, an address with a login in it, or anything
 * that is not a `.pmtiles` file gives null, and the screen keeps its plain background. Pure.
 */
export function readProtomapsConfig(env: Record<string, string | undefined>): ProtomapsConfig | null {
  const raw = env.LOCAL_INTEL_BASEMAP_PMTILES_URL?.trim() ?? "";
  if (raw === "") return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "") return null;
  if (!parsed.pathname.toLowerCase().endsWith(".pmtiles")) return null;
  return { url: parsed.toString() };
}
