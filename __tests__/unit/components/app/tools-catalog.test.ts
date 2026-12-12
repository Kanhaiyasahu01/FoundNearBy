/**
 * @jest-environment node
 */
import {
  groupedToolFeatures,
  visibleToolFeatures,
} from "@/components/app/tools-catalog";

const ALL = { posts: true, media: true, gbpConfigured: true, websiteTool: true };
/** The same flags in production: everything the owner has, but not the website test tool. */
const PRODUCTION = { ...ALL, websiteTool: false };

describe("tools catalog (the Tools tab)", () => {
  it("hides posts and media when capabilities are off, keeps the rest", () => {
    const visible = visibleToolFeatures({ ...ALL, posts: false, media: false });
    expect(visible.some((f) => f.id === "posts")).toBe(false);
    expect(visible.some((f) => f.id === "media")).toBe(false);
    expect(visible.some((f) => f.id === "calendar")).toBe(false);
    expect(visible.some((f) => f.id === "actions")).toBe(true);
    expect(visible.some((f) => f.id === "reviews")).toBe(true);
  });

  it("puts the growth tools first, then agent work, analytics and the workspace", () => {
    const groups = groupedToolFeatures(ALL);
    expect(groups.map((g) => g.group)).toEqual(["grow", "agent", "insights", "workspace"]);
    expect(groups[0].label).toBe("Grow your business");
  });

  it("leads the growth group with Reviews (now a tool, not a tab), then posts and photos", () => {
    const grow = groupedToolFeatures(ALL).find((g) => g.group === "grow");
    expect(grow?.items.map((i) => i.id)).toEqual([
      "reviews",
      "posts",
      "media",
      "reviewsAsk",
      "calendar",
      "enquiries",
      "site",
    ]);
    expect(grow?.items[0]).toMatchObject({ href: "/reviews", badge: "reviews" });
  });

  it("puts reports and changes under Analytics, and keeps the visibility audit on the utility shelf only", () => {
    const groups = groupedToolFeatures(ALL);
    expect(groups.find((g) => g.group === "insights")?.items.map((i) => i.id)).toEqual(["score", "reports", "changes"]);
    expect(groups.flatMap((g) => g.items).some((i) => i.id === "audit")).toBe(false);
  });

  it("carries the waiting-for-you count on Actions, and lists the calendar only when posts are supported", () => {
    const ready = visibleToolFeatures(ALL).find((f) => f.id === "ready");
    expect(ready?.badge).toBe("actions");
    expect(visibleToolFeatures(ALL).find((f) => f.id === "calendar")?.href).toBe("/tools/calendar");
    expect(visibleToolFeatures({ ...ALL, posts: false }).some((f) => f.id === "calendar")).toBe(false);
  });

  it("never shows Connect Google when no Google provider is configured", () => {
    const visible = visibleToolFeatures({ ...ALL, posts: false, media: false, gbpConfigured: false });
    expect(visible.some((f) => f.id === "connect")).toBe(false);
  });

  it("shows the website test tool where it is on, and never in production", () => {
    expect(visibleToolFeatures(ALL).find((f) => f.id === "websiteBuilder")).toMatchObject({
      href: "/tools/website",
      group: "agent",
    });
    expect(visibleToolFeatures(PRODUCTION).some((f) => f.id === "websiteBuilder")).toBe(false);
    expect(groupedToolFeatures(PRODUCTION).flatMap((g) => g.items).some((i) => i.id === "websiteBuilder")).toBe(false);
  });
});
