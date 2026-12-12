import { safeNextPath } from "@/server/actions/safe-next";

const FALLBACK = "/actions";

describe("safeNextPath", () => {
  it("accepts an in-app path, with or without a query", () => {
    expect(safeNextPath("/tools/business", FALLBACK)).toBe("/tools/business");
    expect(safeNextPath("/tools/business?sent=1", FALLBACK)).toBe("/tools/business?sent=1");
    expect(safeNextPath("/", FALLBACK)).toBe("/");
  });

  it("refuses other sites, protocol-relative URLs and backslash tricks", () => {
    for (const bad of [
      "https://evil.example",
      "http://evil.example/x",
      "//evil.example",
      "///evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "javascript:alert(1)",
      "evil.example/path",
    ]) {
      expect(safeNextPath(bad, FALLBACK)).toBe(FALLBACK);
    }
  });

  it("refuses control characters, blank, over-long and non-string values", () => {
    expect(safeNextPath("/ok\r\nSet-Cookie: x=1", FALLBACK)).toBe(FALLBACK);
    expect(safeNextPath("/ok\u0000", FALLBACK)).toBe(FALLBACK);
    expect(safeNextPath("", FALLBACK)).toBe(FALLBACK);
    expect(safeNextPath(`/${"a".repeat(200)}`, FALLBACK)).toBe(FALLBACK);
    expect(safeNextPath(null, FALLBACK)).toBe(FALLBACK);
    expect(safeNextPath(42, FALLBACK)).toBe(FALLBACK);
    expect(safeNextPath(undefined, FALLBACK)).toBe(FALLBACK);
  });
});
