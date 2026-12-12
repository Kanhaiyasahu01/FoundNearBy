import type { BusinessSnapshot } from "@/server/business/access";
import { computeVisibilityAudit } from "@/server/audit/score";
import { checkWebsite } from "@/server/audit/website-check";
import { AUDIT_METHODOLOGY_VERSION } from "@/server/audit/methodology";

jest.mock("@/server/audit/website-check", () => ({
  checkWebsite: jest.fn(),
}));

const checkWebsiteMock = checkWebsite as jest.MockedFunction<typeof checkWebsite>;

function location(
  overrides: Partial<NonNullable<BusinessSnapshot["location"]>> = {}
): NonNullable<BusinessSnapshot["location"]> {
  return {
    id: "l1",
    city: "Pune",
    locality: null,
    state: null,
    postalCode: null,
    address: "12 MG Road",
    phone: "+919876543210",
    whatsapp: "+919876543210",
    email: null,
    regularHours: null,
    channels: [],
    ...overrides,
  };
}

function business(overrides: Partial<BusinessSnapshot> = {}): BusinessSnapshot {
  return {
    id: "b1",
    name: "Sharma Hair Studio",
    category: "Salon & Beauty Parlour",
    type: "STOREFRONT",
    description: "Family salon since 2012.",
    website: "https://sharma.example/",
    onboardingStatus: "STARTER_COMPLETE",
    location: location(),
    services: [{ id: "s1", name: "Haircut" }],
    ...overrides,
  };
}

/** Measured weights only: 20+20+10+15 = 65. */
function expectedOverall(scores: {
  profile: number;
  website: number;
  conversion: number;
  google: number;
}): number {
  return Math.round(
    (scores.profile * 20 +
      scores.website * 20 +
      scores.conversion * 10 +
      scores.google * 15) /
      65
  );
}

beforeEach(() => {
  checkWebsiteMock.mockReset();
});

describe("computeVisibilityAudit", () => {
  it("drops unavailable dimensions from the average and never guesses them", async () => {
    checkWebsiteMock.mockResolvedValue({
      ok: true,
      https: true,
      status: 200,
      title: "Sharma",
      error: null,
    });

    const result = await computeVisibilityAudit(
      business({
        location: location({
          channels: [
            {
              channel: "GOOGLE_BUSINESS_PROFILE",
              status: "CONNECTED",
              url: "https://maps.google.com/x",
              externalId: "google:locations/1",
            },
          ],
        }),
      })
    );

    expect(result.methodologyVersion).toBe(AUDIT_METHODOLOGY_VERSION);
    expect(result.measuredCount).toBe(4);
    expect(result.totalDimensions).toBe(7);

    const byKey = Object.fromEntries(result.dimensions.map((d) => [d.key, d]));
    expect(byKey.DIRECTORY).toMatchObject({ score: null, status: "unavailable" });
    expect(byKey.REVIEWS).toMatchObject({ score: null, status: "unavailable" });
    expect(byKey.AI_SEARCH).toMatchObject({ score: null, status: "unavailable" });
    expect(byKey.PROFILE).toMatchObject({ score: 100, status: "measured" });
    expect(byKey.WEBSITE).toMatchObject({ score: 100, status: "measured" });
    expect(byKey.CONVERSION).toMatchObject({ score: 100, status: "measured" });
    expect(byKey.GOOGLE).toMatchObject({ score: 100, status: "measured" });

    expect(
      result.findings
        .filter((f) => f.evidenceLevel === "UNAVAILABLE")
        .map((f) => f.key)
        .sort()
    ).toEqual([
      "ai_search_unavailable",
      "directories_unavailable",
      "reviews_unavailable",
    ]);

    // All measured areas are 100 → overall is 100 even though 3 dims are missing.
    expect(result.overallScore).toBe(100);
    expect(checkWebsiteMock).toHaveBeenCalledWith("https://sharma.example/");
  });

  it("scores a thin starter honestly and points at the first actionable fix", async () => {
    const thin = business({
      description: null,
      website: null,
      location: location({
        address: null,
        whatsapp: null,
        channels: [],
      }),
    });

    const result = await computeVisibilityAudit(thin);

    expect(checkWebsiteMock).not.toHaveBeenCalled();
    expect(result.dimensions.find((d) => d.key === "PROFILE")?.score).toBe(70);
    expect(result.dimensions.find((d) => d.key === "WEBSITE")?.score).toBe(0);
    expect(result.dimensions.find((d) => d.key === "CONVERSION")?.score).toBe(35);
    expect(result.dimensions.find((d) => d.key === "GOOGLE")?.score).toBe(20);
    expect(result.overallScore).toBe(
      expectedOverall({ profile: 70, website: 0, conversion: 35, google: 20 })
    );

    expect(result.findings.map((f) => f.key)).toEqual(
      expect.arrayContaining([
        "missing_website",
        "missing_description",
        "missing_google_link",
        "single_contact_channel",
      ])
    );
    // Critical / high gaps sort before info; summary names the first actionable one.
    expect(result.findings[0].severity).not.toBe("INFO");
    expect(result.summary).toMatch(/^Score \d+\/100 from 4 areas\. Start with:/);
  });

  it("gives partial profile credit instead of zero for a half-filled record", async () => {
    const partial = business({
      name: "Only a name",
      category: "",
      description: null,
      website: null,
      services: [],
      location: location({
        city: "",
        phone: null,
        whatsapp: null,
        address: null,
      }),
    });

    const result = await computeVisibilityAudit(partial);
    const profile = result.dimensions.find((d) => d.key === "PROFILE");
    expect(profile?.score).toBe(14); // name only among the five starter fields
    expect(result.findings.map((f) => f.key)).toEqual(
      expect.arrayContaining([
        "missing_category",
        "missing_city",
        "missing_services",
        "missing_contact",
      ])
    );
  });

  it("skips the address gap for service-area businesses", async () => {
    checkWebsiteMock.mockResolvedValue({
      ok: true,
      https: true,
      status: 200,
      title: "On the go",
      error: null,
    });

    const result = await computeVisibilityAudit(
      business({
        type: "SERVICE_AREA",
        location: location({ address: null }),
      })
    );

    expect(result.findings.map((f) => f.key)).not.toContain("missing_address");
    expect(result.dimensions.find((d) => d.key === "PROFILE")?.score).toBe(100);
  });

  it("scores website reachability from PUBLIC evidence only", async () => {
    checkWebsiteMock.mockResolvedValue({
      ok: false,
      https: true,
      status: null,
      title: null,
      error: "connect ETIMEDOUT",
    });
    const unreachable = await computeVisibilityAudit(business());
    expect(unreachable.dimensions.find((d) => d.key === "WEBSITE")?.score).toBe(25);
    expect(unreachable.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "website_unreachable",
          evidenceLevel: "PUBLIC",
          severity: "HIGH",
        }),
      ])
    );

    checkWebsiteMock.mockResolvedValue({
      ok: true,
      https: false,
      status: 200,
      title: null,
      error: null,
    });
    const insecure = await computeVisibilityAudit(business());
    expect(insecure.dimensions.find((d) => d.key === "WEBSITE")?.score).toBe(70);
    expect(insecure.findings.map((f) => f.key)).toEqual(
      expect.arrayContaining(["website_no_https", "website_no_title"])
    );
  });

  it("never treats a test-backend Google connection as CONNECTED evidence", async () => {
    checkWebsiteMock.mockResolvedValue({
      ok: true,
      https: true,
      status: 200,
      title: "Sharma",
      error: null,
    });

    const sandbox = await computeVisibilityAudit(
      business({
        location: location({
          channels: [
            {
              channel: "GOOGLE_BUSINESS_PROFILE",
              status: "CONNECTED",
              url: "https://maps.google.com/x",
              externalId: "sandbox:locations/1",
            },
          ],
        }),
      })
    );
    expect(sandbox.dimensions.find((d) => d.key === "GOOGLE")?.score).toBe(70);
    expect(sandbox.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "google_link_on_file",
          evidenceLevel: "CANONICAL",
        }),
      ])
    );
    expect(sandbox.findings.map((f) => f.key)).not.toContain("google_connected");

    const real = await computeVisibilityAudit(
      business({
        location: location({
          channels: [
            {
              channel: "GOOGLE_BUSINESS_PROFILE",
              status: "CONNECTED",
              url: "https://maps.google.com/x",
              externalId: "google:locations/1",
            },
          ],
        }),
      })
    );
    expect(real.dimensions.find((d) => d.key === "GOOGLE")?.score).toBe(100);
    expect(real.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "google_connected",
          evidenceLevel: "CONNECTED",
        }),
      ])
    );
  });
});
