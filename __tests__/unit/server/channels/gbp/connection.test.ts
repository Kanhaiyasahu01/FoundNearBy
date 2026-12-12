import {
  formatGbpExternalId,
  isLocationResourceName,
  isTestBackendExternalId,
  parseGbpExternalId,
} from "@/server/channels/gbp/connection";

describe("gbp external ids", () => {
  it("round-trips provider and resource name", () => {
    const id = formatGbpExternalId("sandbox", "locations/123");
    expect(id).toBe("sandbox:locations/123");
    expect(parseGbpExternalId(id)).toEqual({
      provider: "sandbox",
      resourceName: "locations/123",
    });
    expect(parseGbpExternalId("local:locations/2001")?.provider).toBe("local");
  });

  it("flags test-backend connections and ignores foreign ids", () => {
    expect(isTestBackendExternalId("sandbox:locations/1")).toBe(true);
    expect(isTestBackendExternalId("local:locations/1")).toBe(true);
    expect(isTestBackendExternalId("google:locations/1")).toBe(false);
    expect(isTestBackendExternalId("locations/1")).toBe(false);
    expect(isTestBackendExternalId(null)).toBe(false);
    expect(parseGbpExternalId("other:locations/1")).toBeNull();
  });

  it("validates location resource names from user input", () => {
    expect(isLocationResourceName("locations/123")).toBe(true);
    expect(isLocationResourceName("accounts/1/locations/2")).toBe(true);
    expect(isLocationResourceName("locations/../x")).toBe(false);
    expect(isLocationResourceName("https://evil.example")).toBe(false);
    expect(isLocationResourceName(undefined)).toBe(false);
  });
});
