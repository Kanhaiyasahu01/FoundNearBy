import type { BusinessSnapshot } from "@/server/business/access";
import { LlmNotConfiguredError } from "@/server/llm/errors";

const generateStructured = jest.fn();
jest.mock("@/server/llm/gateway", () => ({
  generateStructured: (...args: unknown[]) => generateStructured(...args),
}));

import { draftServiceDescriptions } from "@/server/gbp-agent/draft-service-descriptions";

function business(category = "Salon"): BusinessSnapshot {
  return {
    id: "biz_1",
    name: "Sharma Hair Studio",
    category,
    type: "STOREFRONT",
    description: "Family-run salon in Pune.",
    website: null,
    onboardingStatus: "STARTER_COMPLETE",
    location: {
      id: "loc_1",
      city: "Pune",
      locality: null,
      state: null,
      postalCode: null,
      address: null,
      phone: "+919876543210",
      whatsapp: null,
      email: null,
      regularHours: null,
      channels: [],
    },
    services: [],
  };
}

const reply = (items: { name: string; description: string }[]) =>
  generateStructured.mockResolvedValue({ data: { items }, agentRunId: "run_1" });

beforeEach(() => generateStructured.mockReset());

describe("draftServiceDescriptions", () => {
  it("returns a checked description for each service it was asked about", async () => {
    reply([
      { name: "Haircut", description: "Cut and finish for men and women." },
      { name: "Hair spa", description: "A relaxing scalp and hair treatment." },
    ]);

    const result = await draftServiceDescriptions({
      business: business(),
      names: ["Haircut", "Hair spa"],
    });

    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.drafts.get("Haircut")).toBe("Cut and finish for men and women.");
    expect(result.failed).toEqual([]);
  });

  it("makes ONE call and gives the AI only the owner's own facts", async () => {
    reply([{ name: "Haircut", description: "Cut and finish." }]);

    await draftServiceDescriptions({ business: business(), names: ["Haircut", "Facial"] });

    expect(generateStructured).toHaveBeenCalledTimes(1);
    const request = generateStructured.mock.calls[0][0] as { system: string; user: string };
    expect(request.user).toContain("Business name: Sharma Hair Studio");
    expect(request.user).toContain("City: Pune");
    expect(request.user).toContain("- Haircut");
    expect(request.user).toContain("- Facial");
    expect(request.user).toContain("Family-run salon in Pune.");
    expect(request.system).toMatch(/Never state a price/);
  });

  it("drops a draft that states a price, an award or a guarantee, and counts it as failed", async () => {
    reply([
      { name: "Haircut", description: "Haircut for Rs. 300." },
      { name: "Facial", description: "The best facial in town." },
      { name: "Hair spa", description: "A relaxing scalp and hair treatment." },
    ]);

    const result = await draftServiceDescriptions({
      business: business(),
      names: ["Haircut", "Facial", "Hair spa"],
    });

    expect(result.status === "ok" && [...result.drafts.keys()]).toEqual(["Hair spa"]);
    expect(result.status === "ok" && result.failed).toEqual(["Haircut", "Facial"]);
  });

  it("drops a cure claim for a healthcare business (F3 done-when)", async () => {
    reply([{ name: "Gum care", description: "This treatment cures gum disease." }]);

    const result = await draftServiceDescriptions({
      business: business("Dental clinic"),
      names: ["Gum care"],
    });

    expect(result.status === "ok" && result.drafts.size).toBe(0);
    expect(result.status === "ok" && result.failed).toEqual(["Gum care"]);
  });

  it("ignores a service the AI added by itself, and a service it skipped is reported", async () => {
    reply([
      { name: "Haircut", description: "Cut and finish." },
      { name: "Free car wash", description: "A car wash for customers." },
    ]);

    const result = await draftServiceDescriptions({
      business: business(),
      names: ["Haircut", "Facial"],
    });

    expect(result.status === "ok" && [...result.drafts.keys()]).toEqual(["Haircut"]);
    expect(result.status === "ok" && result.failed).toEqual(["Facial"]);
  });

  it("matches names ignoring case and returns them as the owner wrote them", async () => {
    reply([{ name: "HAIRCUT", description: "Cut and finish." }]);

    const result = await draftServiceDescriptions({ business: business(), names: ["Haircut"] });

    expect(result.status === "ok" && result.drafts.get("Haircut")).toBe("Cut and finish.");
  });

  it("asks for at most 30 services in one call, and nothing when none are given", async () => {
    reply([]);
    const many = Array.from({ length: 45 }, (_, i) => `Service ${i}`);
    await draftServiceDescriptions({ business: business(), names: many });
    const request = generateStructured.mock.calls[0][0] as { user: string };
    expect(request.user.match(/^- /gm)).toHaveLength(30);

    generateStructured.mockClear();
    const none = await draftServiceDescriptions({ business: business(), names: ["  "] });
    expect(none).toEqual({ status: "ok", drafts: new Map(), failed: [] });
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("says so when the AI is off, and when the call fails, without throwing", async () => {
    generateStructured.mockRejectedValue(new LlmNotConfiguredError());
    expect(await draftServiceDescriptions({ business: business(), names: ["Haircut"] })).toEqual({
      status: "off",
    });

    jest.spyOn(console, "error").mockImplementation(() => undefined);
    generateStructured.mockRejectedValue(new Error("boom"));
    expect(await draftServiceDescriptions({ business: business(), names: ["Haircut"] })).toEqual({
      status: "error",
    });
  });
});
