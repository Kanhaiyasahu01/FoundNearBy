/** @jest-environment node */
import { DemoGbpProvider, type DemoStateStore } from "@/server/channels/gbp/demo/provider";
import { createRoutingProvider } from "@/server/channels/gbp/demo/routing";
import { buildDemoState, type DemoState } from "@/server/channels/gbp/demo/state";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import { isDemoEnabled, isDemoOrganization } from "@/server/demo/config";
import { buildSamplePoints } from "@/server/demo/rank-sample";

const owner = { organizationId: "demo_abc" };
const listing = "locations/demo-abc";

function memoryStore(): DemoStateStore {
  const rows = new Map<string, DemoState>([[owner.organizationId, buildDemoState(listing, new Date("2026-12-12T00:00:00Z"))]]);
  return {
    load: async (id) => (rows.has(id) ? structuredClone(rows.get(id)!) : null),
    save: async (id, state) => void rows.set(id, structuredClone(state)),
  };
}

describe("demo Google provider", () => {
  it("keeps an approved change so it can be read back", async () => {
    const provider = new DemoGbpProvider(memoryStore());
    const [review] = await provider.listReviews(owner);
    await provider.replyToReview(owner, review.name, "Thank you");
    await provider.updateLocation(owner, listing, { description: "Family dentist", addServices: [{ name: "Braces" }] });

    expect((await provider.listReviews(owner))[0].replyComment).toBe("Thank you");
    const [location] = await provider.listLocations(owner);
    expect(location.description).toBe("Family dentist");
    expect(location.serviceNames).toContain("Braces");
  });

  it("refuses a workspace it holds nothing for", async () => {
    await expect(new DemoGbpProvider(memoryStore()).listReviews({ organizationId: "demo_gone" })).rejects.toThrow("expired");
  });
});

describe("routing", () => {
  const realList = jest.fn(async () => []);
  const real = { id: "google", isSandbox: false, listReviews: realList } as unknown as GbpProvider;

  it("never sends a demo workspace to Google, and sends everyone else there", async () => {
    const routed = createRoutingProvider(real, new DemoGbpProvider(memoryStore()));
    expect(await routed.listReviews(owner, listing)).not.toHaveLength(0);
    expect(realList).not.toHaveBeenCalled();
    await routed.listReviews({ organizationId: "org_real" }, listing);
    expect(realList).toHaveBeenCalledTimes(1);
  });

  it("says Google is not set up for a real workspace on a demo-only server", async () => {
    const routed = createRoutingProvider(null, new DemoGbpProvider(memoryStore()));
    await expect(routed.listReviews({ organizationId: "org_real" }, listing)).rejects.toThrow("not set up");
  });
});

describe("demo switch and sample rankings", () => {
  it("is off unless DEMO_LOGIN=on", () => {
    expect(isDemoEnabled({})).toBe(false);
    expect(isDemoEnabled({ DEMO_LOGIN: "on" })).toBe(true);
    expect(isDemoOrganization("cmabc")).toBe(false);
  });

  it("ranks the clinic best at its own door", () => {
    const points = buildSamplePoints({ center: { lat: 18.5, lng: 73.7 }, gridSize: 5, radiusM: 2000, subjectPlaceId: "me", penalty: 0 });
    expect(points).toHaveLength(25);
    const centre = points.find((p) => p.row === 2 && p.col === 2)!;
    expect(centre.rank).toBeLessThanOrEqual(Math.min(...points.map((p) => p.rank)) + 2);
    expect(new Set(centre.sightings.map((s) => s.rank)).size).toBe(centre.sightings.length);
  });
});
