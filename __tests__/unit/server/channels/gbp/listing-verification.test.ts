import { GbpListingVerification } from "@/generated/prisma/enums";
import {
  isListingWriteBlocked,
  toListingVerification,
} from "@/server/channels/gbp/listing-verification";

describe("toListingVerification", () => {
  it("maps provider domain values onto the persisted enum", () => {
    expect(toListingVerification("verified")).toBe(
      GbpListingVerification.VERIFIED
    );
    expect(toListingVerification("unverified")).toBe(
      GbpListingVerification.UNVERIFIED
    );
    expect(toListingVerification("unknown")).toBe(
      GbpListingVerification.UNKNOWN
    );
  });
});

describe("isListingWriteBlocked", () => {
  it("hard-blocks only real Google UNVERIFIED listings", () => {
    expect(
      isListingWriteBlocked(
        GbpListingVerification.UNVERIFIED,
        "google:locations/123"
      )
    ).toBe(true);
  });

  it("soft-allows UNKNOWN so we do not block before the first read", () => {
    expect(
      isListingWriteBlocked(
        GbpListingVerification.UNKNOWN,
        "google:locations/123"
      )
    ).toBe(false);
  });

  it("never blocks verified listings", () => {
    expect(
      isListingWriteBlocked(
        GbpListingVerification.VERIFIED,
        "google:locations/123"
      )
    ).toBe(false);
  });

  it("never blocks test backends (sandbox / local)", () => {
    expect(
      isListingWriteBlocked(
        GbpListingVerification.UNVERIFIED,
        "sandbox:locations/abc"
      )
    ).toBe(false);
    expect(
      isListingWriteBlocked(
        GbpListingVerification.UNVERIFIED,
        "local:locations/abc"
      )
    ).toBe(false);
  });
});
