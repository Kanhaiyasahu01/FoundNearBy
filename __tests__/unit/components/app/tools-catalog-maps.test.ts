/**
 * @jest-environment node
 */
import { groupedToolFeatures, visibleToolFeatures } from "@/components/app/tools-catalog";
import { listUtilityTools } from "@/components/app/utility-tools-catalog";

const BASE = { posts: true, media: true, gbpConfigured: true, websiteTool: true };

describe("Maps ranking in the Tools tab", () => {
  it("is hidden until a data provider is configured, so nothing promises a feature that is not there", () => {
    expect(visibleToolFeatures(BASE).some((f) => f.id === "mapsRanking")).toBe(false);
    expect(visibleToolFeatures({ ...BASE, mapsRanking: false }).some((f) => f.id === "mapsRanking")).toBe(false);
  });

  it("sits second in Grow your business, straight after Reviews, marked Premium", () => {
    const grow = groupedToolFeatures({ ...BASE, mapsRanking: true }).find((g) => g.group === "grow");
    expect(grow?.items.map((i) => i.id).slice(0, 3)).toEqual(["reviews", "mapsRanking", "posts"]);
    expect(grow?.items[1]).toMatchObject({ href: "/tools/maps", title: "Maps ranking", premium: true });
  });

  it("is the only premium tile, and does not need Google posts or photos", () => {
    const visible = visibleToolFeatures({ posts: false, media: false, gbpConfigured: true, websiteTool: false, mapsRanking: true });
    expect(visible.filter((f) => f.premium).map((f) => f.id)).toEqual(["mapsRanking"]);
  });

  it("keeps the old Competitor scan tile as a direct link to the competitors on the same screen", () => {
    const tile = listUtilityTools().find((t) => t.id === "competitors");
    expect(tile).toMatchObject({ status: "live", href: "/tools/maps#competitors" });
  });
});
