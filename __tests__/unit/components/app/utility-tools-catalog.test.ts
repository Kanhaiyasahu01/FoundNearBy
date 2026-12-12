/**
 * @jest-environment node
 */
import {
  groupedUtilityTools,
  isUtilityToolsPath,
  listUtilityTools,
} from "@/components/app/utility-tools-catalog";

describe("utility tools catalog", () => {
  it("lists live Visibility audit and Soon helpers", () => {
    const tools = listUtilityTools();
    const visibility = tools.find((t) => t.id === "visibility");
    expect(visibility?.status).toBe("live");
    expect(visibility?.href).toBe("/tools/audit");
    expect(tools.filter((t) => t.status === "soon").length).toBeGreaterThan(0);
    expect(
      tools.filter((t) => t.status === "soon").every((t) => t.href === null)
    ).toBe(true);
  });

  it("groups into Check and Ideas", () => {
    const groups = groupedUtilityTools();
    expect(groups.map((g) => g.group)).toEqual(["check", "ideas"]);
    expect(groups[0]?.items.some((i) => i.id === "visibility")).toBe(true);
    expect(groups[1]?.items.map((i) => i.id)).toEqual(["keywords"]);
  });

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
