import type { ProfileInput } from "@/server/business/schemas";
import { mergeWithExistingBusiness } from "@/server/business/gbp-first-profile";
import { signInDestination } from "@/server/business/sign-in-destination";
import { accessFromGate, VERIFY_FIRST_MESSAGE } from "@/server/channels/gbp/google-access";
import {
  GOOGLE_SUPPORT_URL,
  GOOGLE_VERIFY_URL,
  verifyCue,
} from "@/server/channels/gbp/verify-cue";

describe("signInDestination: Google permission is asked up front, at sign-in only", () => {
  it("sends a brand-new owner, or one whose business is not connected, straight to the Google consent", () => {
    expect(signInDestination({ providerOn: true, connectedListing: false })).toEqual({
      to: "consent",
      checkGoogle: false,
    });
  });

  it("sends an owner with a connected listing to the dashboard and asks for a fresh Google check", () => {
    expect(signInDestination({ providerOn: true, connectedListing: true })).toEqual({
      to: "dashboard",
      checkGoogle: true,
    });
  });

  it("asks for nothing when Google is not configured, whatever the owner has", () => {
    expect(signInDestination({ providerOn: false, connectedListing: false })).toEqual({
      to: "dashboard",
      checkGoogle: false,
    });
    expect(signInDestination({ providerOn: false, connectedListing: true }).to).toBe("dashboard");
  });
});

describe("verifyCue: the red chip beside Edit profile", () => {
  it("shows while Google reports the listing as unverified, linking to Google's verify page", () => {
    const cue = verifyCue({ blocked: true });
    expect(cue).toMatchObject({ label: "Not verified, verify now", href: GOOGLE_VERIFY_URL, tone: "red" });
    expect(GOOGLE_VERIFY_URL).toBe("https://business.google.com/locations");
  });

  it("gives each Google state its own wording, and an amber tone only while Google is reviewing", () => {
    expect(verifyCue({ blocked: true }, { kind: "verification_pending" })).toMatchObject({
      label: "Verification started, enter your code",
      tone: "red",
    });
    expect(verifyCue({ blocked: true }, { kind: "under_review" })).toMatchObject({ tone: "amber" });
    expect(verifyCue({ blocked: true }, { kind: "duplicate" })?.label).toMatch(/duplicate/i);
  });

  it("sends a suspended or disabled listing to Google Support, because verifying cannot fix it", () => {
    for (const kind of ["suspended", "disabled"] as const) {
      expect(verifyCue({ blocked: true }, { kind })?.href).toBe(GOOGLE_SUPPORT_URL);
    }
  });

  it("shows nothing when the live read says verified even though the stored status is stale", () => {
    expect(verifyCue({ blocked: true }, { kind: "verified" })).toBeNull();
  });

  it("shows nothing for a verified, unknown or test-backend listing (we never claim 'not verified' unasked)", () => {
    expect(verifyCue({ blocked: false })).toBeNull();
  });
});

describe("mergeWithExistingBusiness: linking Google must not lose what the owner typed", () => {
  const fromGoogle = {
    name: "Sunrise Medical Store",
    category: "Medical store",
    type: "STOREFRONT",
    city: "Bilaspur",
    phone: undefined,
    whatsapp: undefined,
    email: undefined,
    description: "From Google.",
    services: [],
  } as unknown as ProfileInput;

  const existing = {
    category: "Pharmacy",
    services: [{ name: "Medicines" }, { name: "Lab tests" }],
    location: { phone: "+919691516927", whatsapp: "+919000000001", email: "owner@example.in" },
  };

  it("keeps WhatsApp, email, the category label and the phone and services Google does not have", () => {
    const merged = mergeWithExistingBusiness(fromGoogle, existing);
    expect(merged).toMatchObject({
      category: "Pharmacy",
      phone: "+919691516927",
      whatsapp: "+919000000001",
      email: "owner@example.in",
      services: ["Medicines", "Lab tests"],
      // Google still leads for what it holds.
      name: "Sunrise Medical Store",
      description: "From Google.",
    });
  });

  it("lets Google's phone and services win when it has them", () => {
    const merged = mergeWithExistingBusiness(
      { ...fromGoogle, phone: "+911111111111", services: ["Haircut"] } as ProfileInput,
      existing
    );
    expect(merged.phone).toBe("+911111111111");
    expect(merged.services).toEqual(["Haircut"]);
  });

  it("falls back to Google's category label only when the owner has none", () => {
    expect(mergeWithExistingBusiness(fromGoogle, { ...existing, category: "  " }).category).toBe("Medical store");
  });
});

describe("accessFromGate: an unverified listing pauses everything that uses Google", () => {
  it("pauses with the verify-first message when the listing is blocked", () => {
    expect(accessFromGate({ blocked: true })).toEqual({ allowed: false, reason: VERIFY_FIRST_MESSAGE });
  });

  it("allows a verified, unknown-status or test-backend listing", () => {
    expect(accessFromGate({ blocked: false })).toEqual({ allowed: true });
  });
});
