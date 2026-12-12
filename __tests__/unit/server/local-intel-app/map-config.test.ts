import { OSM_COPYRIGHT_URL, resolveMapBase } from "@/server/local-intel-app/map-config";

const PROVIDER = "https://tiles.example.com/{z}/{x}/{y}.png?key=abc";
const PLAIN = { kind: "plain" };

describe("resolveMapBase", () => {
  it("uses the plain background by default, in testing and in production alike, and fetches nothing from a public map server", () => {
    for (const env of [{}, { NODE_ENV: "development" }, { NODE_ENV: "production" }, { NODE_ENV: "production", LOCAL_INTEL_TEST_GUARD: "off" }, { LOCAL_INTEL_TEST_GUARD: "on" }]) {
      expect(resolveMapBase(env)).toEqual(PLAIN);
    }
  });

  it("never returns nothing, so the pins are always drawn", () => {
    for (const env of [{}, { NODE_ENV: "production" }, { LOCAL_INTEL_MAP_TILE_URL: "off" }, { LOCAL_INTEL_MAP_TILE_URL: "junk" }]) {
      expect(resolveMapBase(env)).not.toBeNull();
    }
  });

  it("uses a provider's address when one is set, in any environment, with its credit", () => {
    expect(resolveMapBase({ NODE_ENV: "production", LOCAL_INTEL_MAP_TILE_URL: PROVIDER })).toMatchObject({ kind: "tiles", urlTemplate: PROVIDER });
    expect(resolveMapBase({ LOCAL_INTEL_MAP_TILE_URL: PROVIDER })).toMatchObject({ kind: "tiles", urlTemplate: PROVIDER });
    const credited = resolveMapBase({ LOCAL_INTEL_MAP_TILE_URL: PROVIDER, LOCAL_INTEL_MAP_ATTRIBUTION: "© MapTiler © OpenStreetMap contributors" });
    expect(credited).toMatchObject({ attribution: "© MapTiler © OpenStreetMap contributors" });
    expect(resolveMapBase({ LOCAL_INTEL_MAP_TILE_URL: PROVIDER })).toMatchObject({ attribution: "© OpenStreetMap contributors" });
  });

  it("links the credit to the provider's own page when given, and only ever to an https address", () => {
    const page = "https://provider.example.com/credits";
    expect(resolveMapBase({ LOCAL_INTEL_MAP_TILE_URL: PROVIDER, LOCAL_INTEL_MAP_ATTRIBUTION_URL: page })).toMatchObject({ attributionUrl: page });
    for (const bad of ["javascript:alert(1)", "http://provider.example.com/credits", "not a url", ""]) {
      expect(resolveMapBase({ LOCAL_INTEL_MAP_TILE_URL: PROVIDER, LOCAL_INTEL_MAP_ATTRIBUTION_URL: bad })).toMatchObject({ attributionUrl: OSM_COPYRIGHT_URL });
    }
  });

  it.each([
    ["not https", "http://tiles.example.com/{z}/{x}/{y}.png"],
    ["missing a placeholder", "https://tiles.example.com/{z}/{x}.png"],
    ["not an address", "https://{z}{x}{y}"],
    ["javascript", "javascript:alert(1)//{z}{x}{y}"],
    ["placeholders in the host", "https://{z}.tiles.example.com/{x}/{y}.png"],
    ["credentials in the address", "https://user@tiles.example.com/{z}/{x}/{y}.png"],
    ["a bare number as host", "https://1234/{z}/{x}/{y}.png"],
  ])("ignores an invalid address (%s), so a bad setting can never put an unsafe address on the page", (_name, url) => {
    expect(resolveMapBase({ NODE_ENV: "production", LOCAL_INTEL_MAP_TILE_URL: url })).toEqual(PLAIN);
    expect(resolveMapBase({ NODE_ENV: "development", LOCAL_INTEL_MAP_TILE_URL: url })).toEqual(PLAIN);
  });

  it("can be turned off, which gives the plain background even with an address set", () => {
    expect(resolveMapBase({ LOCAL_INTEL_MAP_TILE_URL: "off" })).toEqual(PLAIN);
    expect(resolveMapBase({ LOCAL_INTEL_MAP_TILE_URL: " OFF " })).toEqual(PLAIN);
  });
});
