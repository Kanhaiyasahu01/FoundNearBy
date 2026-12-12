import {
  chooseServices,
  displayFieldValue,
  GBP_DETECTABLE_FIELDS,
  parseFieldValue,
  parseServiceValue,
  serializeServicesCurrent,
  servicesCurrentNames,
  toLocationPatch,
} from "@/server/actions/payload";

const proposal = JSON.stringify({
  add: [
    { name: "Haircut", description: "Cut and finish." },
    { name: "Facial" },
    { name: "haircut" },
    { name: "  Beard   trim " },
  ],
});

describe("services action value", () => {
  it("trims names and keeps a repeated name (ignoring case) once", () => {
    const parsed = parseServiceValue(proposal);
    expect(parsed?.add.map((s) => s.name)).toEqual(["Haircut", "Facial", "Beard   trim"]);
  });

  it("rejects bad shapes: not JSON, empty list, empty name, over-long name or description, too many", () => {
    expect(parseServiceValue("nope")).toBeNull();
    expect(parseServiceValue(JSON.stringify({ add: [] }))).toBeNull();
    expect(parseServiceValue(JSON.stringify({ add: [{ name: "  " }] }))).toBeNull();
    expect(parseServiceValue(JSON.stringify({ add: [{ name: "n".repeat(141) }] }))).toBeNull();
    expect(
      parseServiceValue(JSON.stringify({ add: [{ name: "ok", description: "d".repeat(251) }] }))
    ).toBeNull();
    expect(
      parseServiceValue(
        JSON.stringify({ add: Array.from({ length: 31 }, (_, i) => ({ name: `s${i}` })) })
      )
    ).toBeNull();
    expect(parseFieldValue("services", "nope").ok).toBe(false);
  });

  it("maps an approved value to an add-only patch", () => {
    const value = parseFieldValue("services", proposal);
    expect(value.ok).toBe(true);
    if (!value.ok) return;
    expect(toLocationPatch({ field: "services", value: value.value })).toEqual({
      addServices: [
        { name: "Haircut", description: "Cut and finish." },
        { name: "Facial" },
        { name: "Beard   trim" },
      ],
    });
  });

  it("shows names (and descriptions) to the owner, and what is already on Google", () => {
    expect(displayFieldValue("services", proposal)).toBe(
      "Haircut: Cut and finish.\nFacial\nBeard   trim"
    );
    expect(displayFieldValue("services", serializeServicesCurrent(["b", "A"]))).toBe("A, b");
    expect(displayFieldValue("services", serializeServicesCurrent([]))).toBe("No services yet");
  });

  it("round-trips the 'already on Google' side", () => {
    expect(servicesCurrentNames(serializeServicesCurrent(["Facial"]))).toEqual(["Facial"]);
    expect(servicesCurrentNames("nope")).toBeNull();
  });

  it("is checked by detection, unlike categories", () => {
    expect(GBP_DETECTABLE_FIELDS).toContain("services");
  });
});

describe("chooseServices (tick and edit on the approval screen)", () => {
  // Parsed proposal order: 0 = Haircut (has a description), 1 = Facial, 2 = Beard trim.
  const names = (value: string) => parseServiceValue(value)?.add.map((s) => s.name);

  it("keeps only the ticked rows, in proposal order", () => {
    const result = chooseServices(proposal, [{ index: 1 }, { index: 0 }], "general");
    expect(result.ok && names(result.value)).toEqual(["Haircut", "Facial"]);
  });

  it("keeps the proposed description unless the box was edited, and blank clears it", () => {
    const result = chooseServices(
      proposal,
      [{ index: 0 }, { index: 1, description: "  Deep   cleansing facial. " }, { index: 2, description: "" }],
      "general"
    );
    expect(result.ok && parseServiceValue(result.value)?.add).toEqual([
      { name: "Haircut", description: "Cut and finish." },
      { name: "Facial", description: "Deep cleansing facial." },
      { name: "Beard   trim" },
    ]);
    // What to remember on the profile, including the cleared one.
    expect(result.ok && result.descriptions).toEqual([
      { name: "Haircut", description: "Cut and finish." },
      { name: "Facial", description: "Deep cleansing facial." },
      { name: "Beard   trim", description: null },
    ]);
  });

  it("ignores a row that was never proposed, so a forged form adds nothing new", () => {
    const result = chooseServices(proposal, [{ index: 1 }, { index: 7 }, { index: -1 }, { index: 1.5 }], "general");
    expect(result.ok && names(result.value)).toEqual(["Facial"]);
    expect(chooseServices(proposal, [{ index: 9 }], "general").ok).toBe(false);
  });

  it("fails when nothing is ticked or the proposal is unreadable", () => {
    expect(chooseServices(proposal, [], "general")).toEqual({
      ok: false,
      error: "Tick at least one service to add.",
    });
    expect(chooseServices("nope", [{ index: 0 }], "general").ok).toBe(false);
  });

  it("refuses a description that fails the checks, naming the service", () => {
    const tooLong = chooseServices(proposal, [{ index: 1, description: "x".repeat(251) }], "general");
    expect(tooLong).toEqual({ ok: false, error: "Facial: Keep it under 250 characters." });
    const link = chooseServices(proposal, [{ index: 1, description: "Book at www.example.com" }], "general");
    expect(!link.ok && link.error).toMatch(/Facial: Links are not allowed/);
  });

  it("holds a healthcare business to its rules: no cure claims in a description", () => {
    const edit = { index: 1, description: "This treatment cures acne for good." };
    expect(chooseServices(proposal, [edit], "general").ok).toBe(true);
    const blocked = chooseServices(proposal, [edit], "healthcare");
    expect(!blocked.ok && blocked.error).toMatch(/Facial: .*cure/i);
  });
});
