import { buildAttributeProposal } from "@/server/actions/attribute-change";
import { parseAttributeAnswers } from "@/server/actions/attribute-form";
import {
  isOwnerOnlyAttribute,
  MAX_ATTRIBUTE_SUGGESTIONS,
  parseSuggestionParam,
  profileEvidenceText,
  serializeSuggestionParam,
  suggestionCandidates,
  vetSuggestions,
  type RawAttributeSuggestion,
} from "@/server/actions/attribute-suggest";
import type { GbpAttributeMeta, GbpAttributeValue } from "@/server/channels/gbp/types";

const meta = (m: Partial<GbpAttributeMeta> & Pick<GbpAttributeMeta, "id" | "valueType" | "displayName">): GbpAttributeMeta => ({
  groupDisplayName: null,
  repeatable: m.valueType === "REPEATED_ENUM",
  deprecated: false,
  options: [],
  ...m,
});

const WHEELCHAIR = "attributes/wheelchair_accessible_entrance";
const WIFI = "attributes/wi_fi";
const CARDS = "attributes/pay_credit_card_types_accepted";
const MENU = "attributes/url_menu";
const WOMEN = "attributes/is_owned_by_women";
const OLD = "attributes/has_delivery_legacy";
const NFC = "attributes/pay_mobile_nfc";

const metas: GbpAttributeMeta[] = [
  meta({ id: WHEELCHAIR, valueType: "BOOL", displayName: "Wheelchair-accessible entrance", groupDisplayName: "Accessibility" }),
  meta({
    id: WIFI,
    valueType: "ENUM",
    displayName: "Wi-Fi",
    options: [
      { value: "free_wi_fi", displayName: "Free Wi-Fi" },
      { value: "paid_wi_fi", displayName: "Paid Wi-Fi" },
      { value: "no_wi_fi", displayName: "No Wi-Fi" },
    ],
  }),
  meta({
    id: CARDS,
    valueType: "REPEATED_ENUM",
    displayName: "Credit cards accepted",
    options: [
      { value: "visa", displayName: "Visa" },
      { value: "mastercard", displayName: "Mastercard" },
      { value: "none_accepted", displayName: "None accepted" },
    ],
  }),
  meta({ id: MENU, valueType: "URL", displayName: "Menu link" }),
  meta({ id: WOMEN, valueType: "BOOL", displayName: "Women-owned", groupDisplayName: "Identifies as" }),
  meta({ id: OLD, valueType: "BOOL", displayName: "Delivery (old)", deprecated: true }),
  meta({ id: NFC, valueType: "BOOL", displayName: "Mobile payments: NFC" }),
];

const none = { choices: [], unsetChoices: [], uris: [] } as const;
const effective = new Map<string, GbpAttributeValue>([[NFC, { id: NFC, valueType: "BOOL", bool: true, ...none }]]);

const profileText = profileEvidenceText({
  description: "Family salon with a step-free entrance. We offer free Wi-Fi and take Visa and Mastercard cards.",
  services: [{ name: "Haircut" }, { name: "Hair spa" }],
});

const vet = (raw: RawAttributeSuggestion[], eff = effective, text = profileText) =>
  vetSuggestions(raw, { metas, effective: eff, profileText: text });

describe("isOwnerOnlyAttribute", () => {
  it("is true for 'identifies as', ownership and who-is-welcome attributes, and false for ordinary ones", () => {
    expect(isOwnerOnlyAttribute(metas.find((m) => m.id === WOMEN)!)).toBe(true);
    expect(isOwnerOnlyAttribute(meta({ id: "attributes/identifies_as_veteran_owned", valueType: "BOOL", displayName: "Veteran-owned" }))).toBe(true);
    expect(isOwnerOnlyAttribute(meta({ id: "attributes/lgbtq_friendly", valueType: "BOOL", displayName: "LGBTQ+ friendly" }))).toBe(true);
    expect(isOwnerOnlyAttribute(meta({ id: "attributes/x", valueType: "BOOL", displayName: "Safe space" }))).toBe(true);
    expect(isOwnerOnlyAttribute(meta({ id: "attributes/x", valueType: "BOOL", displayName: "Hidden", groupDisplayName: "Identifies as" }))).toBe(true);
    expect(isOwnerOnlyAttribute(metas.find((m) => m.id === WIFI)!)).toBe(false);
    expect(isOwnerOnlyAttribute(metas.find((m) => m.id === WHEELCHAIR)!)).toBe(false);
  });
});

describe("suggestionCandidates", () => {
  it("leaves out deprecated, owner-only, link and already-set attributes", () => {
    expect(suggestionCandidates(metas, effective).map((m) => m.id)).toEqual([WHEELCHAIR, WIFI, CARDS]);
  });
});

describe("vetSuggestions: only what the owner's own text supports, only positive, only allowed", () => {
  it("keeps a yes/no, a one-choice and a many-choice suggestion whose quote is in the text", () => {
    const result = vet([
      { id: WHEELCHAIR, choices: ["yes"], evidence: "step-free entrance" },
      { id: WIFI, choices: ["free_wi_fi"], evidence: "free Wi-Fi" },
      { id: CARDS, choices: ["mastercard", "visa"], evidence: "take Visa and Mastercard cards" },
    ]);
    expect(result.map((s) => [s.id, s.choices])).toEqual([
      [WHEELCHAIR, ["yes"]],
      [WIFI, ["free_wi_fi"]],
      [CARDS, ["visa", "mastercard"]],
    ]);
    expect(result[2].choiceLabels).toEqual(["Visa", "Mastercard"]);
  });

  it("drops a quote that is not in the owner's text, is too short, or only matches inside a word", () => {
    expect(vet([{ id: WIFI, choices: ["free_wi_fi"], evidence: "complimentary internet" }])).toEqual([]);
    expect(vet([{ id: WHEELCHAIR, choices: ["yes"], evidence: "a" }])).toEqual([]);
    expect(vet([{ id: WHEELCHAIR, choices: ["yes"], evidence: "step-fre" }])).toEqual([]);
    // Words are compared whole, ignoring case and punctuation.
    expect(vet([{ id: WHEELCHAIR, choices: ["yes"], evidence: "STEP FREE ENTRANCE" }])).toHaveLength(1);
  });

  it("drops unknown, deprecated, owner-only, link and already-set attributes", () => {
    const text = `${profileText} women owned. delivery. menu. nfc.`;
    const raw: RawAttributeSuggestion[] = [
      { id: "attributes/unknown", choices: ["yes"], evidence: "step-free entrance" },
      { id: OLD, choices: ["yes"], evidence: "delivery" },
      { id: WOMEN, choices: ["yes"], evidence: "women owned" },
      { id: MENU, choices: ["https://x.example"], evidence: "menu" },
      { id: NFC, choices: ["yes"], evidence: "nfc" },
    ];
    expect(vet(raw, effective, text)).toEqual([]);
  });

  it("never accepts a No: not for a yes/no, not for a choice that says no or none", () => {
    expect(vet([{ id: WHEELCHAIR, choices: ["no"], evidence: "step-free entrance" }])).toEqual([]);
    expect(vet([{ id: WIFI, choices: ["no_wi_fi"], evidence: "free Wi-Fi" }])).toEqual([]);
    expect(vet([{ id: CARDS, choices: ["visa", "none_accepted"], evidence: "Visa and Mastercard" }])).toEqual([]);
  });

  it("drops an answer that does not fit its kind or lists a choice Google does not", () => {
    expect(vet([{ id: WIFI, choices: ["free_wi_fi", "paid_wi_fi"], evidence: "free Wi-Fi" }])).toEqual([]);
    expect(vet([{ id: WIFI, choices: ["gold_wi_fi"], evidence: "free Wi-Fi" }])).toEqual([]);
    expect(vet([{ id: CARDS, choices: [], evidence: "Visa and Mastercard" }])).toEqual([]);
    expect(vet([{ id: CARDS, choices: ["amex"], evidence: "Visa and Mastercard" }])).toEqual([]);
    expect(vet([{ id: WHEELCHAIR, choices: ["yes", "no"], evidence: "step-free entrance" }])).toEqual([]);
  });

  it("keeps each attribute once and stops at the cap", () => {
    const twice = vet([
      { id: WIFI, choices: ["free_wi_fi"], evidence: "free Wi-Fi" },
      { id: WIFI, choices: ["paid_wi_fi"], evidence: "free Wi-Fi" },
    ]);
    expect(twice).toHaveLength(1);

    const many = Array.from({ length: 30 }, (_, i) => meta({ id: `attributes/flag_${i}`, valueType: "BOOL", displayName: `Flag ${i}` }));
    const result = vetSuggestions(
      many.map((m) => ({ id: m.id, choices: ["yes"], evidence: "step-free entrance" })),
      { metas: many, effective: new Map(), profileText }
    );
    expect(result).toHaveLength(MAX_ATTRIBUTE_SUGGESTIONS);
  });

  it("finds nothing to suggest when there is no profile text", () => {
    expect(vet([{ id: WHEELCHAIR, choices: ["yes"], evidence: "step-free entrance" }], effective, "")).toEqual([]);
    expect(profileEvidenceText({ description: null, services: [] })).toBe("");
  });
});

describe("the link that carries suggestions to the card is never trusted", () => {
  it("round-trips real suggestions", () => {
    const real = vet([{ id: WIFI, choices: ["free_wi_fi"], evidence: "free Wi-Fi" }]);
    const parsed = parseSuggestionParam(serializeSuggestionParam(real));
    expect(vet(parsed)).toEqual(real);
  });

  it("a crafted link with invented evidence, an owner-only id or a No fills in nothing", () => {
    const crafted = JSON.stringify([
      { id: WIFI, choices: ["free_wi_fi"], evidence: "Your description promises gigabit Wi-Fi" },
      { id: WOMEN, choices: ["yes"], evidence: "Family salon" },
      { id: WHEELCHAIR, choices: ["no"], evidence: "step-free entrance" },
    ]);
    expect(vet(parseSuggestionParam(crafted))).toEqual([]);
  });

  it("shows the owner's words as matched, not whatever a link put around them", () => {
    const [shown] = vet([{ id: WIFI, choices: ["free_wi_fi"], evidence: "  FREE Wi-Fi!!  " }]);
    expect(shown.evidence).toBe("free wi fi");
    // Markup around the words is not words, so it cannot match the owner's text at all.
    expect(vet([{ id: WIFI, choices: ["free_wi_fi"], evidence: "<script>free Wi-Fi</script>" }])).toEqual([]);
  });

  it("a long set is trimmed to fit instead of silently vanishing", () => {
    const long = Array.from({ length: 10 }, (_, i) => ({
      id: `attributes/${"x".repeat(60)}${i}`,
      label: "L",
      valueType: "ENUM" as const,
      choices: ["c"],
      choiceLabels: ["C"],
      evidence: "word ".repeat(32).trim(),
    }));
    const serialized = serializeSuggestionParam(long);
    expect(serialized.length).toBeLessThan(4000);
    expect(parseSuggestionParam(serialized).length).toBeGreaterThan(0);
  });

  it("garbage, oversized or wrongly shaped input yields nothing", () => {
    expect(parseSuggestionParam(undefined)).toEqual([]);
    expect(parseSuggestionParam("not json")).toEqual([]);
    expect(parseSuggestionParam('{"id":"x"}')).toEqual([]);
    expect(parseSuggestionParam(JSON.stringify([{ id: 1, choices: [], evidence: "x" }]))).toEqual([]);
    expect(parseSuggestionParam(JSON.stringify([{ id: "a", choices: [1], evidence: "x" }]))).toEqual([]);
    expect(parseSuggestionParam("[" + "0,".repeat(3000) + "0]")).toEqual([]);
  });
});

describe("a suggestion the owner resets is left alone", () => {
  it("setting a filled-in yes/no back to Not set, or unticking every box, proposes nothing", () => {
    const form = new FormData();
    form.append(`t:${WHEELCHAIR}`, "BOOL");
    form.append(`a:${WHEELCHAIR}`, ""); // reset to Not set
    form.append(`t:${CARDS}`, "REPEATED_ENUM"); // every box unticked
    const parsed = parseAttributeAnswers(form);
    if (!parsed.ok) throw new Error(parsed.error);
    const result = buildAttributeProposal({ metas, current: [], pending: null, changes: parsed.changes });
    expect(result).toEqual({ ok: false, error: expect.stringContaining("nothing to send") });
  });
});
