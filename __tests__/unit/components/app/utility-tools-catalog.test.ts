/**
 * @jest-environment node
 */
import { isUtilityToolsPath } from "@/components/app/utility-tools-catalog";

describe("utility tool paths", () => {
  it("lights Tools only for the hub, audit, and future /tools/u paths", () => {
    expect(isUtilityToolsPath("/tools")).toBe(true);
    expect(isUtilityToolsPath("/tools/audit")).toBe(true);
    expect(isUtilityToolsPath("/tools/audit/abc")).toBe(true);
    expect(isUtilityToolsPath("/tools/u/nap")).toBe(true);
    expect(isUtilityToolsPath("/tools/actions")).toBe(false);
    expect(isUtilityToolsPath("/tools/posts")).toBe(false);
    expect(isUtilityToolsPath("/dashboard")).toBe(false);
    expect(isUtilityToolsPath(null)).toBe(false);
  });
});
