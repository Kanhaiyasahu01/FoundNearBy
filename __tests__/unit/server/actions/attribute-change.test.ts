import {
  approvedAttributesProblem,
  buildAttributeProposal,
  storedFromGoogle,
  type AttributeChange,
} from "@/server/actions/attribute-change";
import {
  attributeChangeIsOnGoogle,
  displayAttributeValue,
  displayAttributesCurrent,
  parseAttributeValue,
  parseAttributesCurrentFull,
  serializeAttributeValue,
  serializeAttributesCurrent,
  toAttributePatch,
  touchedAttributeChanged,
} from "@/server/actions/attribute-payload";
import {
  displayFieldValue,
  GBP_DETECTABLE_FIELDS,
  GBP_FIELDS,
  parseFieldValue,
  toLocationPatch,
} from "@/server/actions/payload";
import type { GbpAttributeMeta, GbpAttributeValue } from "@/server/channels/gbp/types";

const metas: GbpAttributeMeta[] = [
  { id: "attributes/pay_mobile_nfc", valueType: "BOOL", displayName: "Mobile payments: NFC", groupDisplayName: "Payments", repeatable: false, deprecated: false, options: [] },
  { id: "attributes/wheelchair_accessible_entrance", valueType: "BOOL", displayName: "Wheelchair-accessible entrance", groupDisplayName: null, repeatable: false, deprecated: false, options: [] },
  {
    id: "attributes/wi_fi",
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
    id: "attributes/pay_credit_card_types_accepted",
    valueType: "REPEATED_ENUM",
    displayName: "Credit cards accepted",
    groupDisplayName: null,
    repeatable: true,
    deprecated: false,
    options: [
      { value: "visa", displayName: "Visa" },
      { value: "mastercard", displayName: "Mastercard" },
      { value: "rupay", displayName: "RuPay" },
    ],
  },
  { id: "attributes/url_menu", valueType: "URL", displayName: "Menu link", groupDisplayName: null, repeatable: false, deprecated: false, options: [] },
  { id: "attributes/has_delivery_legacy", valueType: "BOOL", displayName: "Delivery (old)", groupDisplayName: null, repeatable: false, deprecated: true, options: [] },
];

const none = { choices: [], unsetChoices: [], uris: [] } as const;
const onGoogle: GbpAttributeValue[] = [
  { id: "attributes/pay_mobile_nfc", valueType: "BOOL", bool: true, ...none },
  { id: "attributes/wi_fi", valueType: "ENUM", bool: null, choices: ["free_wi_fi"], unsetChoices: [], uris: [] },
  {
    id: "attributes/pay_credit_card_types_accepted",
    valueType: "REPEATED_ENUM",
    bool: null,
    choices: ["visa", "mastercard"],
    unsetChoices: [],
    uris: [],
  },
];

function build(changes: AttributeChange[], pending = null as ReturnType<typeof parseAttributeValue>) {
  return buildAttributeProposal({ metas, current: onGoogle, pending, changes });
}

describe("buildAttributeProposal: what the owner can ask for", () => {
  it("sets a yes/no, a choice and a link, and records what Google showed for the touched ones", () => {
    const result = build([
      { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
      { kind: "enum", id: "attributes/wi_fi", choice: "paid_wi_fi" },
      { kind: "url", id: "attributes/url_menu", uri: "https://menu.example/m" },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.set.map((a) => a.id)).toEqual([
      "attributes/wheelchair_accessible_entrance",
      "attributes/wi_fi",
      "attributes/url_menu",
    ]);
    expect(result.value.unset).toEqual([]);
    // Only wi_fi was set on Google among the touched ones.
    expect(result.current.map((a) => a.id)).toEqual(["attributes/wi_fi"]);
    expect(result.current[0].choices).toEqual(["free_wi_fi"]);
  });

  it("turns a deselected card into an explicit 'no', keeps earlier choices, and never touches the rest", () => {
    const result = build([
      { kind: "multi", id: "attributes/pay_credit_card_types_accepted", choices: ["visa", "rupay"] },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cards = result.value.set[0];
    expect(cards.choices).toEqual(["visa", "rupay"]);
    expect(cards.unsetChoices).toEqual(["mastercard"]);
    expect(result.value.set).toHaveLength(1); // wi_fi and NFC are not in the change
    expect(result.current[0].choices).toEqual(["visa", "mastercard"]);
  });

  it("removes an attribute only when it is set on Google", () => {
    const removed = build([{ kind: "remove", id: "attributes/wi_fi" }]);
    expect(removed.ok && removed.value.unset.map((a) => a.id)).toEqual(["attributes/wi_fi"]);
    expect(build([{ kind: "remove", id: "attributes/url_menu" }]).ok).toBe(false);
  });

  it("says so when the change is already how Google is", () => {
    const result = build([{ kind: "bool", id: "attributes/pay_mobile_nfc", value: true }]);
    expect(result).toMatchObject({ ok: false });
  });

  it("refuses an attribute the category does not allow or that is deprecated", () => {
    expect(build([{ kind: "bool", id: "attributes/not_for_you", value: true }]).ok).toBe(false);
    expect(build([{ kind: "bool", id: "attributes/has_delivery_legacy", value: true }]).ok).toBe(false);
  });

  it("refuses a malformed id, a wrong kind of answer, an unlisted choice and a non-https link", () => {
    expect(build([{ kind: "bool", id: "pay_mobile_nfc", value: true }]).ok).toBe(false);
    expect(build([{ kind: "bool", id: "attributes/wi_fi", value: true }]).ok).toBe(false);
    expect(build([{ kind: "enum", id: "attributes/wi_fi", choice: "super_fast" }]).ok).toBe(false);
    expect(
      build([{ kind: "multi", id: "attributes/pay_credit_card_types_accepted", choices: ["visa", "diners"] }]).ok
    ).toBe(false);
    expect(build([{ kind: "url", id: "attributes/url_menu", uri: "http://x.example" }]).ok).toBe(false);
    expect(build([{ kind: "url", id: "attributes/url_menu", uri: "not a link" }]).ok).toBe(false);
  });

  it("refuses an empty request and the same attribute twice", () => {
    expect(build([]).ok).toBe(false);
    expect(
      build([
        { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
        { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: false },
      ]).ok
    ).toBe(false);
  });
});

describe("buildAttributeProposal: a change that is already waiting is never dropped", () => {
  it("builds the new change on top of the waiting one, so the latest action carries both", () => {
    const first = build([{ kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true }]);
    if (!first.ok) throw new Error("setup");
    const second = build([{ kind: "enum", id: "attributes/wi_fi", choice: "paid_wi_fi" }], first.value);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.set.map((a) => a.id).sort()).toEqual([
      "attributes/wheelchair_accessible_entrance",
      "attributes/wi_fi",
    ]);
  });

  it("lets a later change to the same attribute replace the waiting one, and undoing it nets out", () => {
    const first = build([{ kind: "bool", id: "attributes/pay_mobile_nfc", value: false }]);
    if (!first.ok) throw new Error("setup");
    const undo = build([{ kind: "bool", id: "attributes/pay_mobile_nfc", value: true }], first.value);
    // Back to what Google shows: nothing left to send.
    expect(undo.ok).toBe(false);
  });

  it("carries a waiting removal and a later set of another attribute together", () => {
    const first = build([{ kind: "remove", id: "attributes/wi_fi" }]);
    if (!first.ok) throw new Error("setup");
    const second = build([{ kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true }], first.value);
    expect(second.ok && second.value.unset.map((a) => a.id)).toEqual(["attributes/wi_fi"]);
    expect(second.ok && second.value.set.map((a) => a.id)).toEqual(["attributes/wheelchair_accessible_entrance"]);
  });
});

describe("approvedAttributesProblem (re-checked when sending)", () => {
  it("passes a valid value and refuses one that is no longer allowed or fits", () => {
    const ok = build([{ kind: "enum", id: "attributes/wi_fi", choice: "paid_wi_fi" }]);
    if (!ok.ok) throw new Error("setup");
    expect(approvedAttributesProblem(ok.value, metas)).toBeNull();
    // The category changed: wi_fi is no longer offered.
    expect(approvedAttributesProblem(ok.value, metas.filter((m) => m.id !== "attributes/wi_fi"))).not.toBeNull();
    // Deprecated since it was proposed.
    expect(
      approvedAttributesProblem(
        ok.value,
        metas.map((m) => (m.id === "attributes/wi_fi" ? { ...m, deprecated: true } : m))
      )
    ).not.toBeNull();
  });
});

describe("touchedAttributeChanged (was it edited on Google since the owner looked?)", () => {
  const first = build([
    { kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: true },
    { kind: "remove", id: "attributes/wi_fi" },
  ]);
  if (!first.ok) throw new Error("setup");
  const second = build([{ kind: "bool", id: "attributes/wheelchair_accessible_entrance", value: false }], first.value);
  if (!second.ok) throw new Error("setup");
  const seen = parseAttributesCurrentFull(serializeAttributesCurrent(second.current, second.carried))!;
  const wheelchairTrue: GbpAttributeValue = { id: "attributes/wheelchair_accessible_entrance", valueType: "BOOL", bool: true, ...none };

  it("accepts what Google showed at proposal time, and what the change it was built on sets or removes", () => {
    // Nothing landed yet: wheelchair absent, as when proposed.
    expect(touchedAttributeChanged(second.value, seen, onGoogle)).toBe(false);
    // The earlier change landed: wheelchair true.
    expect(touchedAttributeChanged(second.value, seen, [...onGoogle, wheelchairTrue])).toBe(false);
  });

  it("refuses any other value for a touched attribute", () => {
    const edited: GbpAttributeValue = { ...wheelchairTrue, bool: false };
    expect(touchedAttributeChanged(second.value, seen, [...onGoogle, edited])).toBe(true);
  });

  it("accepts a removal carried from the earlier change as 'absent', and ignores untouched attributes", () => {
    // An action that also removes Wi-Fi, built when Wi-Fi was set, on top of a change that removes it.
    const wifi = onGoogle.find((v) => v.id === "attributes/wi_fi")!;
    const removal = { set: [], unset: [{ id: "attributes/wi_fi", label: "Wi-Fi" }] };
    const seenRemoval = parseAttributesCurrentFull(
      serializeAttributesCurrent([storedFromGoogle(wifi)], removal)
    )!;
    const withoutWifi = onGoogle.filter((v) => v.id !== "attributes/wi_fi");
    // The earlier removal landed: 'absent' is fine.
    expect(touchedAttributeChanged(removal, seenRemoval, withoutWifi)).toBe(false);
    // Wi-Fi was changed to something else on Google: not fine.
    const edited = { ...wifi, choices: ["paid_wi_fi"] };
    expect(touchedAttributeChanged(removal, seenRemoval, [...withoutWifi, edited])).toBe(true);
    // Edits to attributes the change does not touch never matter.
    expect(
      touchedAttributeChanged(second.value, seen, [...onGoogle, { id: "attributes/url_menu", valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["https://x.example"] }])
    ).toBe(false);
  });
});

describe("stored value, display and read-back", () => {
  const proposal = build([
    { kind: "multi", id: "attributes/pay_credit_card_types_accepted", choices: ["visa", "rupay"] },
    { kind: "enum", id: "attributes/wi_fi", choice: "paid_wi_fi" },
    { kind: "remove", id: "attributes/pay_mobile_nfc" },
  ]);
  if (!proposal.ok) throw new Error("setup");
  const stored = serializeAttributeValue(proposal.value);

  it("round-trips, and refuses an empty value or one that sets and removes the same attribute", () => {
    expect(parseAttributeValue(stored)).toEqual(proposal.value);
    expect(parseAttributeValue(JSON.stringify({ set: [], unset: [] }))).toBeNull();
    expect(parseAttributeValue("not json")).toBeNull();
    const bad = { set: [proposal.value.set[0]], unset: [{ id: proposal.value.set[0].id, label: "x" }] };
    expect(parseAttributeValue(JSON.stringify(bad))).toBeNull();
  });

  it("reads in plain words, for what we will send and for what is on Google now", () => {
    const text = displayAttributeValue(stored)!;
    expect(text).toContain("Credit cards accepted: Visa, RuPay (not: Mastercard)");
    expect(text).toContain("Wi-Fi: Paid Wi-Fi");
    expect(text).toContain("Remove: Mobile payments: NFC");
    expect(displayFieldValue("attributes", stored)).toBe(text);

    const now = serializeAttributesCurrent(proposal.current);
    expect(displayAttributesCurrent(now)).toContain("Wi-Fi: Free Wi-Fi");
    expect(displayFieldValue("attributes", now)).toContain("Mobile payments: NFC: Yes");
    expect(displayAttributesCurrent(serializeAttributesCurrent([]))).toBe("Not set on Google yet");
  });

  it("maps to the provider patch and is never sent as a location patch", () => {
    const patch = toAttributePatch(proposal.value);
    expect(patch.set.map((v) => v.id)).toEqual([
      "attributes/pay_credit_card_types_accepted",
      "attributes/wi_fi",
    ]);
    expect(patch.unset).toEqual(["attributes/pay_mobile_nfc"]);
    expect(() => toLocationPatch({ field: "attributes", value: stored })).toThrow();
  });

  it("confirms only when every set attribute matches and every removed one is gone", () => {
    const written: GbpAttributeValue[] = [
      { id: "attributes/pay_credit_card_types_accepted", valueType: "REPEATED_ENUM", bool: null, choices: ["rupay", "visa"], unsetChoices: [], uris: [] },
      { id: "attributes/wi_fi", valueType: "ENUM", bool: null, choices: ["paid_wi_fi"], unsetChoices: [], uris: [] },
    ];
    expect(attributeChangeIsOnGoogle(proposal.value, written)).toBe(true);
    // Untouched attributes elsewhere do not matter.
    expect(
      attributeChangeIsOnGoogle(proposal.value, [
        ...written,
        { id: "attributes/url_menu", valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["https://x.example"] },
      ])
    ).toBe(true);
    // A value that did not take, or a removal that did not happen, is not confirmed.
    expect(attributeChangeIsOnGoogle(proposal.value, onGoogle)).toBe(false);
    expect(
      attributeChangeIsOnGoogle(proposal.value, [
        ...written,
        { id: "attributes/pay_mobile_nfc", valueType: "BOOL", bool: true, ...none },
      ])
    ).toBe(false);
  });

  it("is a profile field the owner starts: validated on approve, and never part of detection", () => {
    expect(GBP_FIELDS).toContain("attributes");
    expect(GBP_DETECTABLE_FIELDS).not.toContain("attributes");
    expect(parseFieldValue("attributes", stored)).toEqual({ ok: true, value: stored });
    expect(parseFieldValue("attributes", '{"set":[],"unset":[]}').ok).toBe(false);
  });
});
