/**
 * Draws the base map for a sample area and writes it as an SVG, so the look can be checked by eye and the file size measured.
 * Reads a few small pieces of the map file over the network (the file is never downloaded whole). Spends nothing.
 *
 *   npm run local-intel:basemap-probe -- <pmtiles-url> <lat> <lng> <radiusMeters> <gridSize> <outFile.svg>
 *
 * The map file address is a setting, not built in. For a trial the public Source Cooperative copy works:
 * https://data.source.coop/protomaps/openstreetmap/v4.pmtiles (not for production: copy the file to our own storage).
 */
import { writeFileSync } from "node:fs";
import { buildGrid } from "../src/server/local-intel/core/geo";
import { fitHeatMapView } from "../src/server/local-intel/core/map-view";
import { getBasemapProvider } from "../src/server/local-intel/factory";

const [url, lat, lng, radius, grid, out] = process.argv.slice(2);
if (!url || !lat || !lng || !radius || !grid || !out) {
  console.error("usage: <pmtiles-url> <lat> <lng> <radiusMeters> <gridSize> <outFile.svg>");
  process.exit(2);
}

async function main(): Promise<void> {
  const points = buildGrid({ center: { lat: Number(lat), lng: Number(lng) }, size: Number(grid), radiusM: Number(radius) });
  const view = fitHeatMapView(points);
  // The same factory the app uses, so this checks the real path (setting, source, painter), not a shortcut.
  const provider = getBasemapProvider({ LOCAL_INTEL_BASEMAP_PMTILES_URL: url });
  if (provider === null) throw new Error("not a usable map file address (https, ending in .pmtiles)");
  const started = Date.now();
  const result = await provider.render(view);
  writeFileSync(out, result.svg);
  console.log(`zoom ${view.zoom}, ${view.tiles.length} tiles, svg ${(result.svg.length / 1024).toFixed(0)} KB, ${Date.now() - started} ms -> ${out}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "failed");
  process.exit(1);
});
