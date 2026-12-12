import {
  FEATURE_GROUPS,
  PLAN_IDS,
  PLANS,
  featureCounts,
  formatUsd,
  includes,
  planById,
  plansByBilling,
  yearlyPriceUsd,
  yearlySavingUsd,
} from "@/server/pricing/plans";

describe("the plan catalogue", () => {
  it("has the four plans in order, each once", () => {
    expect(PLANS.map((plan) => plan.id)).toEqual([...PLAN_IDS]);
    expect(new Set(PLANS.map((plan) => plan.id)).size).toBe(4);
  });

  it("splits into two monthly and two one-time plans, with exactly one recommended", () => {
    const { monthly, oneTime } = plansByBilling();
    expect(monthly.map((plan) => plan.id)).toEqual(["essentials", "growth"]);
    expect(oneTime.map((plan) => plan.id)).toEqual(["website", "website-profile"]);
    expect(PLANS.filter((plan) => plan.popular)).toHaveLength(1);
  });

  it("prices every plan, and only monthly plans have a yearly price", () => {
    for (const plan of PLANS) {
      expect(plan.priceUsd).toBeGreaterThan(0);
      expect(plan.yearlyUsd === null).toBe(plan.billing === "one_time");
    }
  });

  it("charges ten months for a year, so two months are free", () => {
    expect(yearlyPriceUsd(69)).toBe(690);
    const essentials = planById("essentials");
    expect(essentials.yearlyUsd).toBe(690);
    expect(yearlySavingUsd(essentials)).toBe(69 * 2);
    expect(yearlySavingUsd(planById("website"))).toBe(0);
  });

  it("has the proposed dollar prices", () => {
    expect(PLANS.map((plan) => plan.priceUsd)).toEqual([699, 999, 69, 99]);
  });

  it("formats dollars", () => {
    expect(formatUsd(69)).toBe("$69");
    expect(formatUsd(1_990)).toBe("$1,990");
    expect(formatUsd(100_000)).toBe("$100,000");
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

  it("only Essentials is open today; the website and analytics plans are coming soon", () => {
    expect(planById("essentials").status).toBe("early_access");
    for (const id of ["website", "website-profile", "growth"] as const) {
      expect(planById(id).status).toBe("coming_soon");
    }
  });

  it("every coming-soon plan has something not yet built behind it", () => {
    for (const id of ["website", "website-profile", "growth"] as const) {
      const counts = featureCounts(id);
      expect(counts.ready).toBeLessThan(counts.total);
    }
  });

  it("the website, analytics, SEO, AEO and GEO features are all marked coming soon", () => {
    const labels = ["Website analytics", "Keyword tracking", "SEO fixes", "AEO: answer engine optimisation", "GEO: generative engine optimisation", "Mobile-first website, up to 5 pages"];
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

  it("the two website plans share the website features, and only the second sets up the profile", () => {
    expect(includes(find("Mobile-first website, up to 5 pages"), "website")).toBe(true);
    expect(includes(find("Mobile-first website, up to 5 pages"), "website-profile")).toBe(true);
    expect(includes(find("Profile set up and optimised"), "website")).toBe(false);
    expect(includes(find("Profile set up and optimised"), "website-profile")).toBe(true);
  });

  it("counts a plan's features and how many are ready", () => {
    const growth = featureCounts("growth");
    expect(growth.total).toBeGreaterThan(featureCounts("essentials").total);
    expect(featureCounts("essentials")).toEqual({ total: featureCounts("essentials").total, ready: featureCounts("essentials").total });
  });
});
