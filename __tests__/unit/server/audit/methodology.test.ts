import {
  AUDIT_DIMENSIONS,
  AUDIT_METHODOLOGY_VERSION,
  V1_UNAVAILABLE,
} from "@/server/audit/methodology";

describe("audit methodology v1", () => {
  it("pins a version so historical scores stay interpretable", () => {
    expect(AUDIT_METHODOLOGY_VERSION).toBe("v1");
  });

  it("lists seven dimensions whose weights sum to 100", () => {
    expect(AUDIT_DIMENSIONS.map((d) => d.key)).toEqual([
      "PROFILE",
      "WEBSITE",
      "CONVERSION",
      "GOOGLE",
      "DIRECTORY",
      "REVIEWS",
      "AI_SEARCH",
    ]);
    expect(AUDIT_DIMENSIONS.reduce((sum, d) => sum + d.weight, 0)).toBe(100);
  });

  it("marks directories, reviews and AI search as unavailable in v1", () => {
    expect([...V1_UNAVAILABLE].sort()).toEqual([
      "AI_SEARCH",
      "DIRECTORY",
      "REVIEWS",
    ]);
    for (const meta of AUDIT_DIMENSIONS) {
      if (V1_UNAVAILABLE.has(meta.key)) continue;
      expect(["PROFILE", "WEBSITE", "CONVERSION", "GOOGLE"]).toContain(meta.key);
    }
  });
});
