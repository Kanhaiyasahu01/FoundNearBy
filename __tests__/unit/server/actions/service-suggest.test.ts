import { buildServiceProposal, MAX_SUPPORTED_SERVICES, parseTickedParam, startsTicked, vetServiceAnswers } from "@/server/actions/service-suggest";

describe("parseTickedParam: the ticks carried back in the address", () => {
  it("reads 0.3.5 as rows 0, 3 and 5", () => {
    expect([...(parseTickedParam("0.3.5", 9) ?? [])]).toEqual([0, 3, 5]);
    expect([...(parseTickedParam(["2"], 9) ?? [])]).toEqual([2]);
  });

  it("ignores rows outside the list and anything that is not a number, and says null when nothing is left", () => {
    expect([...(parseTickedParam("1.9.x.-2.4", 5) ?? [])]).toEqual([1, 4]);
    expect(parseTickedParam("9", 5)).toBeNull();
    expect(parseTickedParam("", 5)).toBeNull();
    expect(parseTickedParam(undefined, 5)).toBeNull();
    expect(parseTickedParam("1".repeat(300), 5)).toBeNull();
  });
});

const GOOGLE_LIST = [
  "Blood-pressure testing",
  "Delivery",
  "Diabetes consultation",
  "Medication review",
  "Prescription filling",
  "Vaccinations",
];

const OWNER_TEXT =
  "Sunrise Medical Store Jogipur is a pharmacy in Bilaspur. We fill prescriptions every day and deliver medicines to nearby villages.";

describe("vetServiceAnswers: the AI may only point at what the owner's own words say", () => {
  it("keeps a service from Google's list whose quote really is in the owner's text, in Google's spelling", () => {
    const kept = vetServiceAnswers(
      [
        { name: "prescription filling", evidence: "We fill prescriptions every day" },
        { name: "DELIVERY", evidence: "deliver medicines to nearby villages" },
      ],
      GOOGLE_LIST,
      OWNER_TEXT
    );
    expect(kept).toEqual([
      { name: "Prescription filling", evidence: "We fill prescriptions every day" },
      { name: "Delivery", evidence: "deliver medicines to nearby villages" },
    ]);
  });

  it("drops a quote that is NOT in the owner's text (an invented justification)", () => {
    expect(vetServiceAnswers([{ name: "Vaccinations", evidence: "we give flu vaccinations to everyone" }], GOOGLE_LIST, OWNER_TEXT)).toEqual([]);
  });

  it("drops a name that is not on Google's list, however well the quote matches", () => {
    expect(vetServiceAnswers([{ name: "Home nursing", evidence: "We fill prescriptions every day" }], GOOGLE_LIST, OWNER_TEXT)).toEqual([]);
  });

  it("drops a quote too short to prove anything, and repeats", () => {
    expect(vetServiceAnswers([{ name: "Delivery", evidence: "we" }], GOOGLE_LIST, OWNER_TEXT)).toEqual([]);
    const kept = vetServiceAnswers(
      [
        { name: "Delivery", evidence: "deliver medicines" },
        { name: "delivery", evidence: "deliver medicines" },
      ],
      GOOGLE_LIST,
      OWNER_TEXT
    );
    expect(kept).toHaveLength(1);
  });

  it("ignores case and punctuation in the quote, like the attribute check", () => {
    const kept = vetServiceAnswers([{ name: "Delivery", evidence: "DELIVER, medicines to nearby villages!" }], GOOGLE_LIST, OWNER_TEXT);
    expect(kept).toHaveLength(1);
  });

  it("returns nothing when the owner wrote no text, and caps the number it keeps", () => {
    expect(vetServiceAnswers([{ name: "Delivery", evidence: "deliver medicines" }], GOOGLE_LIST, "")).toEqual([]);
    const names = Array.from({ length: 20 }, (_, i) => `Service number ${i}`);
    const text = names.join(". ");
    const kept = vetServiceAnswers(names.map((name) => ({ name, evidence: name })), names, text);
    expect(kept).toHaveLength(MAX_SUPPORTED_SERVICES);
  });
});

describe("buildServiceProposal", () => {
  it("puts the services backed by the owner's words first (with the quote), then every other one from Google's list", () => {
    const proposal = buildServiceProposal(GOOGLE_LIST, [{ name: "Delivery", evidence: "deliver medicines" }]);
    expect(proposal[0]).toEqual({ name: "Delivery", source: "google_list", evidence: "deliver medicines" });
    expect(proposal.slice(1).map((s) => s.name)).toEqual(
      GOOGLE_LIST.filter((name) => name !== "Delivery")
    );
    expect(proposal.slice(1).every((s) => s.evidence === undefined && s.source === "google_list")).toBe(true);
  });

  it("offers all of Google's list untouched when nothing is backed (no AI, or nothing clear in the text)", () => {
    const proposal = buildServiceProposal(GOOGLE_LIST, []);
    expect(proposal.map((s) => s.name)).toEqual(GOOGLE_LIST);
    expect(proposal.some((s) => s.evidence)).toBe(false);
  });

  it("never carries more than one write may hold", () => {
    const many = Array.from({ length: 60 }, (_, i) => `Service ${i}`);
    expect(buildServiceProposal(many, [])).toHaveLength(30);
  });
});

describe("startsTicked: only what the owner's own words back is ticked to start", () => {
  it("leaves a Google-list service unticked unless it has a quote", () => {
    expect(startsTicked({ source: "google_list" })).toBe(false);
    expect(startsTicked({ source: "google_list", evidence: "deliver medicines" })).toBe(true);
  });

  it("ticks a service the owner listed themselves (and any older proposal), as before", () => {
    expect(startsTicked({})).toBe(true);
  });
});
