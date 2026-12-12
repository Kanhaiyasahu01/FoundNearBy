import { getBasemapProvider } from "@/server/local-intel/factory";
import { readProtomapsConfig } from "@/server/local-intel/providers/protomaps/config";
import { PAINT_STYLE_VERSION } from "@/server/local-intel/providers/protomaps/paint";

const URL_OK = "https://maps.example.com/tiles/india.pmtiles";

describe("readProtomapsConfig", () => {
  it("accepts an https address of a .pmtiles file", () => {
    expect(readProtomapsConfig({ LOCAL_INTEL_BASEMAP_PMTILES_URL: URL_OK })).toEqual({ url: URL_OK });
    expect(readProtomapsConfig({ LOCAL_INTEL_BASEMAP_PMTILES_URL: `  ${URL_OK}  ` })).toEqual({ url: URL_OK });
    expect(readProtomapsConfig({ LOCAL_INTEL_BASEMAP_PMTILES_URL: "https://x.example/A/B.PMTILES?v=2" })).not.toBeNull();
  });

  it("has no default and no built-in address: unset or empty is not configured", () => {
    expect(readProtomapsConfig({})).toBeNull();
    expect(readProtomapsConfig({ LOCAL_INTEL_BASEMAP_PMTILES_URL: "" })).toBeNull();
    expect(readProtomapsConfig({ LOCAL_INTEL_BASEMAP_PMTILES_URL: "   " })).toBeNull();
  });

  it.each([
    ["plain http", "http://maps.example.com/a.pmtiles"],
    ["a login in the address", "https://user:pass@maps.example.com/a.pmtiles"],
    ["a user name only", "https://user@maps.example.com/a.pmtiles"],
    ["not a map file", "https://maps.example.com/a.json"],
    ["not an address", "maps.example.com/a.pmtiles"],
    ["a script address", "javascript:alert(1)//a.pmtiles"],
    ["a file address", "file:///etc/a.pmtiles"],
  ])("refuses %s", (_name, url) => {
    expect(readProtomapsConfig({ LOCAL_INTEL_BASEMAP_PMTILES_URL: url })).toBeNull();
  });
});

describe("getBasemapProvider", () => {
  it("fails closed: nothing configured means no provider, so the screen keeps its plain background", () => {
    expect(getBasemapProvider({})).toBeNull();
    expect(getBasemapProvider({ LOCAL_INTEL_BASEMAP_PMTILES_URL: "http://nope/a.pmtiles" })).toBeNull();
  });

  it("builds a provider from a good address without touching the network", () => {
    const provider = getBasemapProvider({ LOCAL_INTEL_BASEMAP_PMTILES_URL: URL_OK });
    expect(provider?.styleVersion).toBe(PAINT_STYLE_VERSION);
  });

  it("uses a source it is handed, for tests", async () => {
    const getTile = jest.fn(async () => null);
    const provider = getBasemapProvider({ LOCAL_INTEL_BASEMAP_PMTILES_URL: URL_OK }, { source: { getTile } });
    await provider?.render({ zoom: 13, size: 512, tiles: [{ z: 13, x: 1, y: 2, left: 0, top: 0 }] });
    expect(getTile).toHaveBeenCalledWith(13, 1, 2, undefined);
  });
});
