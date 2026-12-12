import { BACKPRESSURE, decideImprovements, suggestionsToChanges, type ImprovementContext } from "@/server/improvements/weekly-model";
import { descriptionProblems } from "@/server/optimization/rules";
import { withDraftLinks, type HomeScoreModel } from "@/server/optimization/home-model";

const base: ImprovementContext = {
  alreadyThisPeriod: false,
  waiting: 0,
  failing: new Set(["description_length", "attributes"]),
  openDescription: false,
  openAttributes: false,
  descriptionBlocked: false,
  attributesBlocked: false,
  openServices: false,
  servicesBlocked: false,
};

describe("decideImprovements: what FoundNearBy prepares this week", () => {
  it("prepares a description rewrite and attributes when both checks fail", () => {
    expect(decideImprovements(base)).toEqual({ description: true, attributes: true, services: false });
  });

  it("prepares nothing twice in a week, or while many items already wait", () => {
    const all = { ...base, failing: new Set(["description_length", "attributes", "services"]) };
    expect(decideImprovements({ ...all, alreadyThisPeriod: true })).toEqual({ description: false, attributes: false, services: false });
    expect(decideImprovements({ ...all, waiting: BACKPRESSURE })).toEqual({ description: false, attributes: false, services: false });
    expect(decideImprovements({ ...base, waiting: BACKPRESSURE - 1 }).description).toBe(true);
  });

  it("prepares a kind that was never prepared at once, even when this week's run is done; the others keep to the week", () => {
    const all = { ...base, failing: new Set(["description_length", "attributes", "services"]), alreadyThisPeriod: true };
    expect(decideImprovements({ ...all, neverPrepared: { services: true } })).toEqual({ description: false, attributes: false, services: true });
    // Without the flag nothing is due, and a full list still stops everything.
    expect(decideImprovements(all)).toEqual({ description: false, attributes: false, services: false });
    expect(decideImprovements({ ...all, neverPrepared: { services: true }, waiting: BACKPRESSURE })).toEqual({ description: false, attributes: false, services: false });
  });

  it("keeps one open proposal per kind", () => {
    expect(decideImprovements({ ...base, openDescription: true })).toEqual({ description: false, attributes: true, services: false });
    expect(decideImprovements({ ...base, openAttributes: true })).toEqual({ description: true, attributes: false, services: false });
  });

  it("leaves a dismissed (30 days) or just approved (90 days) kind alone, each kind on its own", () => {
    expect(decideImprovements({ ...base, descriptionBlocked: true })).toEqual({ description: false, attributes: true, services: false });
    expect(decideImprovements({ ...base, attributesBlocked: true })).toEqual({ description: true, attributes: false, services: false });
  });

  describe("services: offered when the 'list at least five services' check fails", () => {
    const failing = new Set(["services"]);

    it("is prepared when the check fails and nothing is open or resting", () => {
      expect(decideImprovements({ ...base, failing })).toEqual({ description: false, attributes: false, services: true });
    });

    it("is not prepared when the check passes", () => {
      expect(decideImprovements({ ...base, failing: new Set(["attributes"]) }).services).toBe(false);
    });

    it("keeps one open proposal, and rests after a no (30 days) or a yes (90 days)", () => {
      expect(decideImprovements({ ...base, failing, openServices: true }).services).toBe(false);
      expect(decideImprovements({ ...base, failing, servicesBlocked: true }).services).toBe(false);
    });

    it("waits when the week is done or many items wait, like the other kinds", () => {
      expect(decideImprovements({ ...base, failing, alreadyThisPeriod: true }).services).toBe(false);
      expect(decideImprovements({ ...base, failing, waiting: BACKPRESSURE }).services).toBe(false);
    });
  });

  it("only rewrites a weak description: a missing one is the daily check's job, a good one is left", () => {
    expect(decideImprovements({ ...base, failing: new Set(["description_exists", "description_length"]) }).description).toBe(false);
    expect(decideImprovements({ ...base, failing: new Set(["attributes"]) }).description).toBe(false);
    expect(decideImprovements({ ...base, failing: new Set(["description_local"]) }).description).toBe(true);
  });
});

describe("suggestionsToChanges", () => {
  it("turns vetted suggestions into the changes the approval screen takes", () => {
    expect(
      suggestionsToChanges([
        { id: "attributes/wheelchair", label: "Wheelchair accessible", valueType: "BOOL", choices: ["yes"], choiceLabels: ["Yes"], evidence: "ramp at the entrance" },
        { id: "attributes/pay", label: "Payments", valueType: "REPEATED_ENUM", choices: ["upi", "cash"], choiceLabels: ["UPI", "Cash"], evidence: "we take upi and cash" },
        { id: "attributes/seating", label: "Seating", valueType: "ENUM", choices: ["indoor"], choiceLabels: ["Indoor"], evidence: "indoor seating" },
      ])
    ).toEqual([
      { kind: "bool", id: "attributes/wheelchair", value: true },
      { kind: "multi", id: "attributes/pay", choices: ["upi", "cash"] },
      { kind: "enum", id: "attributes/seating", choice: "indoor" },
    ]);
  });
});

describe("descriptionProblems: Google's description rules", () => {
  it("finds links, phone numbers and promotional wording, and passes clean text", () => {
    expect(descriptionProblems("Visit https://shop.example or www.shop.example")).toEqual(["a link"]);
    expect(descriptionProblems("Call us on +91 98765 43210 today")).toEqual(["a phone number"]);
    expect(descriptionProblems("Best price, 20% off this week")).toEqual(["promotional wording"]);
    expect(descriptionProblems("A family-run pharmacy in Jogipur serving daily medicines.")).toEqual([]);
  });
});

describe("withDraftLinks: a waiting rewrite replaces 'Edit on Google'", () => {
  const model: HomeScoreModel = {
    state: "scored",
    score: 80,
    change: null,
    potentialGain: 4,
    tasks: [
      { id: "description_length", title: "t", detail: "d", fix: "f", fixKind: "write_description", severity: "medium", gain: 2, label: "Edit on Google", href: "https://business.google.com/locations", external: true, overdue: false },
      { id: "post_fresh", title: "p", detail: "d", fix: "f", fixKind: "write_post", severity: "high", gain: 2, label: "Write a post", href: "/tools/posts", external: false, overdue: false },
    ],
  };

  it("points the description tasks at the waiting draft in the review queue, and leaves other tasks alone", () => {
    const linked = withDraftLinks(model, "act12345");
    expect(linked.tasks[0]).toMatchObject({ label: "Review new description", href: "/actions/act12345?queue=1", external: false });
    expect(linked.tasks[1]).toEqual(model.tasks[1]);
  });

  it("changes nothing when no rewrite is waiting", () => {
    expect(withDraftLinks(model, null)).toBe(model);
  });
});
