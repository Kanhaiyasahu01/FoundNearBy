import {
  buildAttributeProposal,
  storedFromGoogle,
} from "@/server/actions/attribute-change";
import {
  attributeFitsControl,
  effectiveAttributes,
  parseAttributeAnswers,
} from "@/server/actions/attribute-form";
import type { AttributeValue } from "@/server/actions/attribute-payload";
import type { GbpAttributeMeta, GbpAttributeValue } from "@/server/channels/gbp/types";

const NFC = "attributes/pay_mobile_nfc";
const WIFI = "attributes/wi_fi";
const CARDS = "attributes/pay_credit_card_types_accepted";
const MENU = "attributes/url_menu";

const metas: GbpAttributeMeta[] = [
  { id: NFC, valueType: "BOOL", displayName: "Mobile payments: NFC", groupDisplayName: "Payments", repeatable: false, deprecated: false, options: [] },
  {
    id: WIFI,
    valueType: "ENUM",
    displayName: "Wi-Fi",
    groupDisplayName: null,
    repeatable: false,
    deprecated: false,
    options: [
      { value: "free_wi_fi", displayName: "Free Wi-Fi" },
      { value: "paid_wi_fi", displayName: "Paid Wi-Fi" },
    ],
  },
  {
    id: CARDS,
    valueType: "REPEATED_ENUM",
    displayName: "Credit cards accepted",
    groupDisplayName: null,
    repeatable: true,
    deprecated: false,
    options: [
      { value: "visa", displayName: "Visa" },
      { value: "mastercard", displayName: "Mastercard" },
    ],
  },
  { id: MENU, valueType: "URL", displayName: "Menu link", groupDisplayName: null, repeatable: false, deprecated: false, options: [] },
];

const none = { choices: [], unsetChoices: [], uris: [] } as const;
const onGoogle: GbpAttributeValue[] = [
  { id: NFC, valueType: "BOOL", bool: true, ...none },
  { id: WIFI, valueType: "ENUM", bool: null, choices: ["free_wi_fi"], unsetChoices: [], uris: [] },
  { id: CARDS, valueType: "REPEATED_ENUM", bool: null, choices: ["visa"], unsetChoices: [], uris: [] },
];

/** A posted form, in the card's field naming. */
function form(entries: [string, string][]) {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

/** What the card posts when the owner touched nothing (every control at its starting value). */
const untouched: [string, string][] = [
  [`t:${NFC}`, "BOOL"], [`a:${NFC}`, "yes"],
  [`t:${WIFI}`, "ENUM"], [`a:${WIFI}`, "free_wi_fi"],
  [`t:${CARDS}`, "REPEATED_ENUM"], [`a:${CARDS}`, "visa"],
  [`t:${MENU}`, "URL"], [`a:${MENU}`, ""],
];

function propose(entries: [string, string][], pending: AttributeValue | null = null) {
  const parsed = parseAttributeAnswers(form(entries));
  if (!parsed.ok) throw new Error(parsed.error);
  return buildAttributeProposal({ metas, current: onGoogle, pending, changes: parsed.changes });
}

describe("parseAttributeAnswers", () => {
  it("reads one change per attribute the card showed, by its kind", () => {
    const parsed = parseAttributeAnswers(form(untouched));
    expect(parsed).toEqual({
      ok: true,
      changes: [
        { kind: "bool", id: NFC, value: true },
        { kind: "enum", id: WIFI, choice: "free_wi_fi" },
        { kind: "multi", id: CARDS, choices: ["visa"] },
        { kind: "remove", id: MENU },
      ],
    });
  });

  it("reads No as false, not as not-set, and an empty answer as a removal", () => {
    const parsed = parseAttributeAnswers(
      form([[`t:${NFC}`, "BOOL"], [`a:${NFC}`, "no"], [`t:${WIFI}`, "ENUM"], [`a:${WIFI}`, ""]])
    );
    expect(parsed).toEqual({
      ok: true,
      changes: [{ kind: "bool", id: NFC, value: false }, { kind: "remove", id: WIFI }],
    });
  });

  it("collects every ticked choice once and treats none ticked as an empty list", () => {
    expect(
      parseAttributeAnswers(
        form([[`t:${CARDS}`, "REPEATED_ENUM"], [`a:${CARDS}`, "visa"], [`a:${CARDS}`, "visa"], [`a:${CARDS}`, "mastercard"]])
      )
    ).toEqual({ ok: true, changes: [{ kind: "multi", id: CARDS, choices: ["visa", "mastercard"] }] });
    expect(parseAttributeAnswers(form([[`t:${CARDS}`, "REPEATED_ENUM"]]))).toEqual({
      ok: true,
      changes: [{ kind: "multi", id: CARDS, choices: [] }],
    });
  });

  it("refuses an unknown kind, an odd yes/no answer, and an empty post", () => {
    expect(parseAttributeAnswers(form([[`t:${NFC}`, "FREE_TEXT"]])).ok).toBe(false);
    expect(parseAttributeAnswers(form([[`t:${NFC}`, "BOOL"], [`a:${NFC}`, "maybe"]])).ok).toBe(false);
    expect(parseAttributeAnswers(form([["something", "else"]])).ok).toBe(false);
  });

  it("refuses a post with more answers than any listing has", () => {
    const entries: [string, string][] = Array.from({ length: 501 }, (_, i) => [`t:attributes/x${i}`, "BOOL"]);
    expect(parseAttributeAnswers(form(entries)).ok).toBe(false);
  });
});

describe("the card's answers through the builder", () => {
  it("an untouched card changes nothing, so there is nothing to send", () => {
    const result = propose(untouched);
    expect(result).toEqual({ ok: false, error: expect.stringContaining("nothing to send") });
  });

  it("only the attributes that really changed are in the proposal", () => {
    const result = propose(
      untouched.map(([name, value]): [string, string] => (name === `a:${WIFI}` ? [name, "paid_wi_fi"] : [name, value]))
    );
    expect(result.ok && result.value.set.map((a) => a.id)).toEqual([WIFI]);
    expect(result.ok && result.value.unset).toEqual([]);
  });

  it("clearing a set attribute removes it, and an attribute never set stays alone", () => {
    const result = propose(
      untouched.map(([name, value]): [string, string] => (name === `a:${NFC}` ? [name, ""] : [name, value]))
    );
    expect(result.ok && result.value.unset.map((a) => a.id)).toEqual([NFC]);
    expect(result.ok && result.value.set).toEqual([]);
  });

  it("unticking the only card turns it into an explicit no", () => {
    const result = propose(untouched.filter(([name]) => name !== `a:${CARDS}`));
    expect(result.ok && result.value.set[0]).toMatchObject({ id: CARDS, choices: [], unsetChoices: ["visa"] });
  });

  it("a multi-choice attribute with nothing ticked that was never set is left alone", () => {
    const result = buildAttributeProposal({
      metas,
      current: [],
      pending: null,
      changes: [
        { kind: "multi", id: CARDS, choices: [] },
        { kind: "bool", id: NFC, value: true },
      ],
    });
    expect(result.ok && result.value.set.map((a) => a.id)).toEqual([NFC]);
  });

  it("the cap counts the net change, not the answers posted", () => {
    const many: GbpAttributeMeta[] = Array.from({ length: 150 }, (_, i) => ({
      id: `attributes/flag_${i}`,
      valueType: "BOOL",
      displayName: `Flag ${i}`,
      groupDisplayName: null,
      repeatable: false,
      deprecated: false,
      options: [],
    }));
    const current: GbpAttributeValue[] = many.map((m) => ({ id: m.id, valueType: "BOOL", bool: true, ...none }));
    // 150 answers, only the first 3 differ from Google (true): fine.
    const few = buildAttributeProposal({
      metas: many,
      current,
      pending: null,
      changes: many.map((m, i) => ({ kind: "bool" as const, id: m.id, value: i >= 3 })),
    });
    expect(few.ok && few.value.set).toHaveLength(3);
    // 101 really different: refused.
    const tooMany = buildAttributeProposal({ metas: many, current, pending: null, changes: many.slice(0, 101).map((m) => ({ kind: "bool" as const, id: m.id, value: false })) });
    expect(tooMany).toEqual({ ok: false, error: expect.stringContaining("too many") });
  });

  it("starting from the waiting change, putting the Google value back undoes it", () => {
    // Waiting: Wi-Fi paid. The card starts from that, so the owner picking Free again is a change.
    const pending: AttributeValue = {
      set: [storedFromGoogle({ id: WIFI, valueType: "ENUM", bool: null, choices: ["paid_wi_fi"], unsetChoices: [], uris: [] }, metas[1])],
      unset: [],
    };
    const result = propose(untouched, pending);
    // The card re-posts Free (what Google shows) over the waiting Paid: nets out to nothing.
    expect(result).toEqual({ ok: false, error: expect.stringContaining("nothing to send") });
  });
});

describe("values the card's controls cannot show are never posted", () => {
  it("fits: nothing set, and ordinary values", () => {
    expect(attributeFitsControl(undefined, metas[3])).toBe(true);
    for (const value of onGoogle) {
      const meta = metas.find((m) => m.id === value.id)!;
      expect(attributeFitsControl(value, meta)).toBe(true);
    }
    expect(attributeFitsControl({ id: MENU, valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["https://a.example/menu"] }, metas[3])).toBe(true);
  });

  it("does not fit: a choice Google no longer lists, a non-https link, several links, an unset yes/no", () => {
    const old = { bool: null, unsetChoices: [] as string[], uris: [] as string[] };
    expect(attributeFitsControl({ id: WIFI, valueType: "ENUM", ...old, choices: ["retired_wi_fi"] }, metas[1])).toBe(false);
    expect(attributeFitsControl({ id: CARDS, valueType: "REPEATED_ENUM", ...old, choices: ["visa", "diners"] }, metas[2])).toBe(false);
    expect(attributeFitsControl({ id: MENU, valueType: "URL", ...old, choices: [], uris: ["http://a.example/menu"] }, metas[3])).toBe(false);
    expect(attributeFitsControl({ id: MENU, valueType: "URL", ...old, choices: [], uris: ["https://a.example/1", "https://a.example/2"] }, metas[3])).toBe(false);
    expect(attributeFitsControl({ id: NFC, valueType: "BOOL", ...old, choices: [] }, metas[0])).toBe(false);
  });

  it("an http:// link already on Google does not block a change to something else", () => {
    const current: GbpAttributeValue[] = [
      ...onGoogle,
      { id: MENU, valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["http://a.example/menu"] },
    ];
    const parsed = parseAttributeAnswers(
      form(
        untouched.map(([name, value]): [string, string] =>
          name === `a:${WIFI}` ? [name, "paid_wi_fi"] : name === `a:${MENU}` ? [name, "http://a.example/menu"] : [name, value]
        )
      )
    );
    if (!parsed.ok) throw new Error(parsed.error);
    const result = buildAttributeProposal({ metas, current, pending: null, changes: parsed.changes });
    expect(result.ok && result.value.set.map((a) => a.id)).toEqual([WIFI]);
  });
});

describe("effectiveAttributes (what the card starts from)", () => {
  it("is Google's values with the waiting change laid over them", () => {
    const pending: AttributeValue = {
      set: [storedFromGoogle({ id: WIFI, valueType: "ENUM", bool: null, choices: ["paid_wi_fi"], unsetChoices: [], uris: [] }, metas[1])],
      unset: [{ id: NFC, label: "Mobile payments: NFC" }],
    };
    const effective = effectiveAttributes(onGoogle, pending);
    expect(effective.get(WIFI)?.choices).toEqual(["paid_wi_fi"]);
    expect(effective.has(NFC)).toBe(false);
    expect(effective.get(CARDS)?.choices).toEqual(["visa"]);
  });

  it("is just Google's values when nothing waits", () => {
    expect([...effectiveAttributes(onGoogle, null).keys()]).toEqual([NFC, WIFI, CARDS]);
  });
});
