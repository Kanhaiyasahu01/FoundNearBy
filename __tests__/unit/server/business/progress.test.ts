import type { BusinessSnapshot, Workspace } from "@/server/business/access";
import {
  firstIncompleteStep,
  isFreshStart,
  needsOnboarding,
  resolveRequestedStep,
} from "@/server/business/progress";

function workspace(business: Partial<BusinessSnapshot> | null): Workspace {
  const full = business
    ? {
        id: "b1",
        name: "Shop",
        category: "",
        type: "STOREFRONT" as const,
        description: null,
        website: null,
        onboardingStatus: "DRAFT" as const,
        location: null,
        services: [],
        ...business,
      }
    : null;
  return {
    organizationId: "o1",
    business: full,
    businesses: full
      ? [
          {
            id: full.id,
            name: full.name,
            category: full.category,
            onboardingStatus: full.onboardingStatus,
          },
        ]
      : [],
  };
}

const LOCATION = {
  id: "l1",
  city: "Pune",
  locality: null,
  state: null,
  postalCode: null,
  address: null,
  phone: null,
  whatsapp: null,
  email: null,
      regularHours: null,
  channels: [],
} as const;

describe("firstIncompleteStep", () => {
  it("starts at basics until a business with a location exists", () => {
    expect(firstIncompleteStep(null)).toBe("basics");
    expect(firstIncompleteStep(workspace(null))).toBe("basics");
    expect(firstIncompleteStep(workspace({}))).toBe("basics");
  });

  it("asks for the offer while category or services are missing", () => {
    expect(firstIncompleteStep(workspace({ location: LOCATION }))).toBe("offer");
    expect(
      firstIncompleteStep(
        workspace({ location: LOCATION, category: "Plumber" })
      )
    ).toBe("offer");
  });

  it("moves to contact once the offer is saved", () => {
    expect(
      firstIncompleteStep(
        workspace({
          location: LOCATION,
          category: "Plumber",
          services: [{ id: "s", name: "Leak repair" }],
        })
      )
    ).toBe("contact");
  });
});

describe("resolveRequestedStep", () => {
  it("allows going back but never skipping ahead", () => {
    expect(resolveRequestedStep("basics", "contact")).toBe("basics");
    expect(resolveRequestedStep("contact", "offer")).toBe("offer");
    expect(resolveRequestedStep("nonsense", "offer")).toBe("offer");
    expect(resolveRequestedStep(undefined, "basics")).toBe("basics");
  });
});

describe("fresh start and gating", () => {
  it("shows the fork only before any business exists", () => {
    expect(isFreshStart(null)).toBe(true);
    expect(isFreshStart(workspace(null))).toBe(true);
    expect(isFreshStart(workspace({}))).toBe(false);
  });

  it("needs onboarding until the starter is complete", () => {
    expect(needsOnboarding(null)).toBe(true);
    expect(needsOnboarding(workspace({ location: LOCATION }))).toBe(true);
    expect(
      needsOnboarding(
        workspace({
          onboardingStatus: "STARTER_COMPLETE",
          category: "Plumber",
          services: [{ id: "s", name: "Leak repair" }],
          location: { ...LOCATION, phone: "+919876543210" },
        })
      )
    ).toBe(false);
  });
});
