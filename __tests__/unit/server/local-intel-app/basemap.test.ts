import { buildGrid, fitHeatMapView } from "@/server/local-intel";
import { areaOfRun, viewOfArea, BASEMAP_PATH } from "@/server/local-intel-app/basemap";
import { MARKETS } from "@tests/helpers/local-intel-fake/fixtures";

/**
 * The picture is drawn for `viewOfArea(area)`, while the screen places the pins on the view it fits to the scan's own points.
 * If those two views ever differ, roads would sit offset under the pins, so they are tested to be identical.
 */
describe("the view a picture is drawn for", () => {
  it.each(MARKETS.map((m) => [m.country, m.center] as const))("is exactly the view the pins use, for each grid size and radius, in %s", (_country, center) => {
    for (const size of [3, 5, 7, 9, 13]) {
      for (const radiusM of [500, 1_000, 3_000, 5_000, 12_000, 40_000]) {
        const points = buildGrid({ center, size, radiusM });
        const pinsView = fitHeatMapView(points);
        const pictureView = viewOfArea({ lat: center.lat, lng: center.lng, gridSize: size, radiusM });
        expect(pictureView).toEqual(pinsView);
      }
    }
  });

  it("is the same when the pins are fitted from points read back in a different order", () => {
    const center = MARKETS[0].center;
    const points = buildGrid({ center, size: 7, radiusM: 4_000 });
    const sorted = [...points].sort((a, b) => a.row - b.row || a.col - b.col);
    const reversed = [...sorted].reverse();
    const picture = viewOfArea({ lat: center.lat, lng: center.lng, gridSize: 7, radiusM: 4_000 });
    expect(fitHeatMapView(sorted).origin).toEqual(picture.origin);
    expect(fitHeatMapView(reversed).origin.y).toBeCloseTo(picture.origin.y, 6);
    expect(fitHeatMapView(reversed).zoom).toBe(picture.zoom);
  });

  it("reads the area off a scan's own record", () => {
    expect(areaOfRun({ centerLat: 22.285, centerLng: 82.079, gridSize: 5, radiusM: 3_000 })).toEqual({ lat: 22.285, lng: 82.079, gridSize: 5, radiusM: 3_000 });
  });

  it("serves pictures from one fixed route", () => {
    expect(BASEMAP_PATH).toBe("/api/local-intel/basemap/");
  });
});
