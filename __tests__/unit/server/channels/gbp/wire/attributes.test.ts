import { GbpApiError } from "@/server/channels/gbp/errors";
import type { GbpAttributeValue } from "@/server/channels/gbp/types";
import {
  buildAttributesUpdate,
  toGbpAttributeMetas,
  toGbpAttributeValues,
} from "@/server/channels/gbp/wire/attributes";

const bool = (id: string, value: boolean): GbpAttributeValue => ({
  id,
  valueType: "BOOL",
  bool: value,
  choices: [],
  unsetChoices: [],
  uris: [],
});

describe("toGbpAttributeValues (what Google sends)", () => {
  it("maps each kind the way Google really returns it", () => {
    const values = toGbpAttributeValues({
      attributes: [
        { name: "attributes/pay_mobile_nfc", valueType: "BOOL", values: [true] },
        { name: "attributes/wi_fi", valueType: "ENUM", values: ["free_wi_fi"] },
        { name: "attributes/url_menu", valueType: "URL", uriValues: [{ uri: "https://m.example" }] },
        {
          name: "attributes/pay_credit_card_types_accepted",
          valueType: "REPEATED_ENUM",
          repeatedEnumValue: { setValues: ["visa"], unsetValues: ["mastercard"] },
        },
      ],
    });

    expect(values).toEqual([
      { id: "attributes/pay_mobile_nfc", valueType: "BOOL", bool: true, choices: [], unsetChoices: [], uris: [] },
      { id: "attributes/wi_fi", valueType: "ENUM", bool: null, choices: ["free_wi_fi"], unsetChoices: [], uris: [] },
      { id: "attributes/url_menu", valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["https://m.example"] },
      {
        id: "attributes/pay_credit_card_types_accepted",
        valueType: "REPEATED_ENUM",
        bool: null,
        choices: ["visa"],
        unsetChoices: ["mastercard"],
        uris: [],
      },
    ]);
  });

  it("keeps explicit 'no' choices when only unset choices are listed (seen on a real listing)", () => {
    // Seen on a real listing: repeatedEnumValue carried only `unsetValues`.
    const [value] = toGbpAttributeValues({
      attributes: [
        {
          name: "attributes/pay_credit_card_types_accepted",
          valueType: "REPEATED_ENUM",
          repeatedEnumValue: { unsetValues: ["visa"] },
        },
      ],
    });
    expect(value.choices).toEqual([]);
    expect(value.unsetChoices).toEqual(["visa"]);
  });

  it("writes explicit 'no' choices back so a masked write does not turn them into unknown", () => {
    const { body } = buildAttributesUpdate("locations/9", {
      set: [
        {
          id: "attributes/pay_credit_card_types_accepted",
          valueType: "REPEATED_ENUM",
          bool: null,
          choices: ["rupay"],
          unsetChoices: ["visa"],
          uris: [],
        },
      ],
      unset: [],
    });
    expect(body.attributes).toEqual([
      {
        name: "attributes/pay_credit_card_types_accepted",
        repeatedEnumValue: { setValues: ["rupay"], unsetValues: ["visa"] },
      },
    ]);
  });

  it("skips a kind it does not know instead of guessing, and handles an empty answer", () => {
    expect(
      toGbpAttributeValues({ attributes: [{ name: "attributes/x", valueType: "SOMETHING_NEW" }] })
    ).toEqual([]);
    expect(toGbpAttributeValues({})).toEqual([]);
  });
});

describe("toGbpAttributeMetas (which attributes a category allows)", () => {
  it("maps the fields Google returns, with options and a group", () => {
    const [meta] = toGbpAttributeMetas({
      attributeMetadata: [
        {
          parent: "attributes/wi_fi",
          valueType: "ENUM",
          displayName: "Wi-Fi",
          groupDisplayName: "Amenities",
          valueMetadata: [{ value: "free_wi_fi", displayName: "Free Wi-Fi" }, { value: "no_wi_fi" }],
        },
      ],
    });
    expect(meta).toEqual({
      id: "attributes/wi_fi",
      valueType: "ENUM",
      displayName: "Wi-Fi",
      groupDisplayName: "Amenities",
      repeatable: false,
      deprecated: false,
      options: [
        { value: "free_wi_fi", displayName: "Free Wi-Fi" },
        { value: "no_wi_fi", displayName: "no_wi_fi" },
      ],
    });
  });

  it("treats a multi-choice attribute as repeatable, carries deprecated, and names an unnamed one by its id", () => {
    const metas = toGbpAttributeMetas({
      attributeMetadata: [
        { parent: "attributes/pay_credit_card_types_accepted", valueType: "REPEATED_ENUM" },
        { parent: "attributes/old_thing", valueType: "BOOL", deprecated: true },
      ],
    });
    expect(metas[0].repeatable).toBe(true);
    expect(metas[1]).toMatchObject({ deprecated: true, displayName: "old_thing", groupDisplayName: null });
  });

  it("skips a kind it does not know", () => {
    expect(
      toGbpAttributeMetas({ attributeMetadata: [{ parent: "attributes/x", valueType: "MAP" }] })
    ).toEqual([]);
  });
});

describe("buildAttributesUpdate (only the masked attributes change)", () => {
  it("builds each kind of value in Google's shape, with the mask naming exactly those attributes", () => {
    const { attributeMask, body } = buildAttributesUpdate("locations/9", {
      set: [
        bool("attributes/pay_mobile_nfc", true),
        { id: "attributes/wi_fi", valueType: "ENUM", bool: null, choices: ["free_wi_fi"], unsetChoices: [], uris: [] },
        {
          id: "attributes/pay_credit_card_types_accepted",
          valueType: "REPEATED_ENUM",
          bool: null,
          choices: ["visa", "mastercard"],
          unsetChoices: [],
          uris: [],
        },
        { id: "attributes/url_menu", valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: ["https://m.example"] },
      ],
      unset: ["attributes/requires_cash_only"],
    });

    expect(attributeMask).toBe(
      "attributes/pay_mobile_nfc,attributes/wi_fi,attributes/pay_credit_card_types_accepted,attributes/url_menu,attributes/requires_cash_only"
    );
    expect(body).toEqual({
      name: "locations/9/attributes",
      attributes: [
        { name: "attributes/pay_mobile_nfc", values: [true] },
        { name: "attributes/wi_fi", values: ["free_wi_fi"] },
        {
          name: "attributes/pay_credit_card_types_accepted",
          repeatedEnumValue: { setValues: ["visa", "mastercard"] },
        },
        { name: "attributes/url_menu", uriValues: [{ uri: "https://m.example" }] },
      ],
    });
  });

  it("removes an attribute by putting it in the mask with no entry", () => {
    const { attributeMask, body } = buildAttributesUpdate("locations/9", {
      set: [],
      unset: ["attributes/wi_fi"],
    });
    expect(attributeMask).toBe("attributes/wi_fi");
    expect(body.attributes).toEqual([]);
  });

  it("refuses an empty change, a malformed id, a duplicate, and an id both set and removed", () => {
    expect(() => buildAttributesUpdate("locations/9", { set: [], unset: [] })).toThrow(GbpApiError);
    expect(() => buildAttributesUpdate("locations/9", { set: [bool("pay_mobile_nfc", true)], unset: [] })).toThrow(
      GbpApiError
    );
    expect(() =>
      buildAttributesUpdate("locations/9", {
        set: [bool("attributes/a", true), bool("attributes/a", false)],
        unset: [],
      })
    ).toThrow(GbpApiError);
    expect(() =>
      buildAttributesUpdate("locations/9", { set: [bool("attributes/a", true)], unset: ["attributes/a"] })
    ).toThrow(GbpApiError);
  });

  it("refuses a value that does not fit its kind", () => {
    const set = (value: GbpAttributeValue) =>
      buildAttributesUpdate("locations/9", { set: [value], unset: [] });
    expect(() => set({ id: "attributes/a", valueType: "BOOL", bool: null, choices: [], unsetChoices: [], uris: [] })).toThrow();
    expect(() =>
      set({ id: "attributes/a", valueType: "ENUM", bool: null, choices: ["x", "y"], unsetChoices: [], uris: [] })
    ).toThrow();
    expect(() => set({ id: "attributes/a", valueType: "URL", bool: null, choices: [], unsetChoices: [], uris: [] })).toThrow();
  });

  it("refuses more than 100 changes at once", () => {
    const set = Array.from({ length: 101 }, (_, i) => bool(`attributes/a${i}`, true));
    expect(() => buildAttributesUpdate("locations/9", { set, unset: [] })).toThrow(GbpApiError);
  });
});
