import { LANES, parseWorkerLanes, typesInLanes, webLanes } from "@/server/jobs/lanes";

describe("lanes", () => {
  it("keeps slow work out of the web process", () => {
    expect(webLanes()).toEqual(["quick"]);
    expect(LANES.heavy.inWebProcess).toBe(false);
    expect(LANES.heavy.timeoutMs).toBeGreaterThan(LANES.quick.timeoutMs);
  });

  it("lists the job types of the requested lanes only", () => {
    const registry = { "gbp.apply": "quick", "site.build": "heavy", "audit.run": "quick" } as const;
    expect(typesInLanes(registry, ["quick"]).sort()).toEqual(["audit.run", "gbp.apply"]);
    expect(typesInLanes(registry, ["heavy"])).toEqual(["site.build"]);
    expect(typesInLanes(registry, [])).toEqual([]);
  });

  it("serves every lane unless WORKER_LANES narrows it", () => {
    expect(parseWorkerLanes(undefined)).toEqual(["quick", "heavy"]);
    expect(parseWorkerLanes(" ")).toEqual(["quick", "heavy"]);
    expect(parseWorkerLanes("heavy")).toEqual(["heavy"]);
    expect(parseWorkerLanes("quick, heavy")).toEqual(["quick", "heavy"]);
  });

  it("fails loudly on an unknown lane name", () => {
    expect(() => parseWorkerLanes("heavvy")).toThrow(/Unknown WORKER_LANES/);
  });
});
