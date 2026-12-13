import {
  FEATURE_GROUPS,
  PLAN_IDS,
  PLANS,
  featureCounts,
  formatInr,
  includes,
  planById,
  yearlyPrice,
  yearlySaving,
} from "@/server/pricing/plans";

describe("the plan catalogue", () => {
  it("has the two plans in order, each once", () => {
    expect(PLANS.map((plan) => plan.id)).toEqual([...PLAN_IDS]);
    expect(new Set(PLANS.map((plan) => plan.id)).size).toBe(2);
  });

  it("bills every plan monthly with a yearly price, with exactly one recommended", () => {
    for (const plan of PLANS) {
      expect(plan.billing).toBe("monthly");
      expect(plan.priceInr).toBeGreaterThan(0);
      expect(plan.yearlyInr).toBe(yearlyPrice(plan.priceInr));
    }
    expect(PLANS.filter((plan) => plan.popular)).toHaveLength(1);
  });

  it("charges ten months for a year, so two months are free", () => {
    expect(yearlyPrice(999)).toBe(9990);
    const essentials = planById("essentials");
    expect(essentials.yearlyInr).toBe(9990);
    expect(yearlySaving(essentials)).toBe(999 * 2);
  });

  it("has the proposed rupee prices", () => {
    expect(PLANS.map((plan) => plan.priceInr)).toEqual([999, 2499]);
  });

  it("formats dollars", () => {
    expect(formatInr(999)).toBe("₹999");
    expect(formatInr(9_990)).toBe("₹9,990");
    expect(formatInr(100_000)).toBe("₹1,00,000");
  });

  it("every plan has a few highlights", () => {
    for (const plan of PLANS) {
      expect(plan.highlights.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("throws on an unknown plan id", () => {
    expect(() => planById("nope" as never)).toThrow("Unknown plan");
  });
});

describe("honest labelling: a plan is only open if everything in it is built", () => {
  it("a plan open to early customers includes no coming-soon feature", () => {
    for (const plan of PLANS.filter((p) => p.status === "early_access")) {
      const counts = featureCounts(plan.id);
      expect(counts.total).toBeGreaterThan(0);
      expect(counts.ready).toBe(counts.total);
    }
  });

  it("only Essentials is open today; Growth is coming soon", () => {
    expect(planById("essentials").status).toBe("early_access");
    expect(planById("growth").status).toBe("coming_soon");
  });

  it("every coming-soon plan has something not yet built behind it", () => {
    const counts = featureCounts("growth");
    expect(counts.ready).toBeLessThan(counts.total);
  });

  it("the analytics, SEO, AEO and GEO features are all marked coming soon", () => {
    const labels = ["Website analytics", "Keyword tracking", "SEO fixes", "AEO: answer engine optimisation", "GEO: generative engine optimisation"];
    const all = FEATURE_GROUPS.flatMap((group) => group.features);
    for (const label of labels) {
      const feature = all.find((f) => f.label === label);
      expect(feature?.status).toBe("coming_soon");
    }
  });

  it("makes no ranking promise in any feature wording", () => {
    const text = FEATURE_GROUPS.flatMap((g) => g.features.flatMap((f) => [f.label, f.hint ?? ""])).join(" ").toLowerCase();
    expect(text).not.toMatch(/rank (#|no\.?|number)|guarantee|top spot|first page/);
  });
});

describe("what each plan includes", () => {
  const all = FEATURE_GROUPS.flatMap((group) => group.features);
  const find = (label: string) => {
    const feature = all.find((f) => f.label === label);
    if (!feature) throw new Error(`no feature ${label}`);
    return feature;
  };

  it("Growth includes everything Essentials does", () => {
    for (const feature of all) {
      if (includes(feature, "essentials")) expect(includes(feature, "growth")).toBe(true);
    }
  });

  it("the advanced profile and website growth features are Growth only", () => {
    const growthOnly = ["Festival and season posts", "Website analytics", "Keyword tracking", "SEO fixes"];
    for (const label of growthOnly) {
      const feature = find(label);
      expect(feature.plans).toEqual(["growth"]);
    }
  });

  it("counts a plan's features and how many are ready", () => {
    const growth = featureCounts("growth");
    expect(growth.total).toBeGreaterThan(featureCounts("essentials").total);
    expect(featureCounts("essentials")).toEqual({ total: featureCounts("essentials").total, ready: featureCounts("essentials").total });
  });
});
