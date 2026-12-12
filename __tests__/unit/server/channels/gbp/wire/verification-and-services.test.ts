import {
  serviceNamesFromItems,
  toGbpLocation,
  toVerificationState,
} from "@/server/channels/gbp/wire/map";

describe("toVerificationState: Google's Voice of Merchant answer", () => {
  it("is verified only when hasVoiceOfMerchant is true", () => {
    expect(toVerificationState({ hasVoiceOfMerchant: true, hasBusinessAuthority: true })).toEqual({
      kind: "verified",
      hasBusinessAuthority: true,
    });
  });

  it("reads a verify block as needs_verification, or verification_pending once a code was sent", () => {
    expect(toVerificationState({ verify: {} }).kind).toBe("needs_verification");
    expect(toVerificationState({ verify: { hasPendingVerification: true } }).kind).toBe(
      "verification_pending"
    );
  });

  it("maps the other reasons Google gives", () => {
    expect(toVerificationState({ waitForVoiceOfMerchant: {} }).kind).toBe("under_review");
    expect(toVerificationState({ resolveOwnershipConflict: {} }).kind).toBe("duplicate");
    expect(
      toVerificationState({ complyWithGuidelines: { recommendationReason: "BUSINESS_LOCATION_DISABLED" } }).kind
    ).toBe("disabled");
    expect(
      toVerificationState({ complyWithGuidelines: { recommendationReason: "BUSINESS_LOCATION_SUSPENDED" } }).kind
    ).toBe("suspended");
  });

  it("never reads an empty answer (Google omits false booleans) as verified", () => {
    expect(toVerificationState({})).toEqual({ kind: "unknown", hasBusinessAuthority: null });
  });
});

describe("serviceNamesFromItems", () => {
  const categories = {
    primaryCategory: {
      name: "categories/gcid:pharmacy",
      serviceTypes: [{ serviceTypeId: "job_type_id:a", displayName: "Prescriptions" }],
    },
    additionalCategories: [
      {
        name: "categories/gcid:medical_supply_store",
        serviceTypes: [{ serviceTypeId: "job_type_id:b", displayName: "Wheelchair hire" }],
      },
    ],
  };

  it("resolves structured services through the primary AND additional categories", () => {
    expect(
      serviceNamesFromItems(
        [
          { structuredServiceItem: { serviceTypeId: "job_type_id:a" } },
          { structuredServiceItem: { serviceTypeId: "job_type_id:b" } },
          { structuredServiceItem: { serviceTypeId: "job_type_id:unknown" } },
          { freeFormServiceItem: { label: { displayName: "Home delivery" } } },
        ],
        categories
      )
    ).toEqual(["Prescriptions", "Wheelchair hire", "Home delivery"]);
  });
});

describe("toGbpLocation with services Google published from other sources", () => {
  const wire = {
    name: "locations/1",
    metadata: { hasVoiceOfMerchant: true, hasGoogleUpdated: true },
    serviceItems: [{ freeFormServiceItem: { label: { displayName: "Own service" } } }],
  };

  it("adds Google's published services to the owner's own, without duplicates", () => {
    const location = toGbpLocation("accounts/1", wire, {
      fields: ["metadata", "serviceItems"],
      serviceItems: [
        { freeFormServiceItem: { label: { displayName: "own service" } } },
        { freeFormServiceItem: { label: { displayName: "Published by users" } } },
      ],
    });
    expect(location.serviceNames).toEqual(["Own service", "Published by users"]);
  });

  it("reports the unreviewed fields, leaving out the metadata flag", () => {
    const location = toGbpLocation("accounts/1", wire, {
      fields: ["metadata", "serviceItems"],
      serviceItems: [],
    });
    expect(location.unreviewedGoogleUpdates).toEqual(["serviceItems"]);
  });

  it("reports nothing unreviewed when Google has no updates", () => {
    expect(toGbpLocation("accounts/1", wire).unreviewedGoogleUpdates).toEqual([]);
  });
});
