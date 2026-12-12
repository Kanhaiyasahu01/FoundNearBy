import { LlmNotConfiguredError } from "@/server/llm/errors";
import type { GbpAttributeMeta } from "@/server/channels/gbp/types";

const generateStructured = jest.fn();
jest.mock("@/server/llm/gateway", () => ({
  generateStructured: (...args: unknown[]) => generateStructured(...args),
}));

import { suggestAttributeAnswers } from "@/server/gbp-agent/suggest-attributes";

const candidates: GbpAttributeMeta[] = [
  { id: "attributes/wi_fi", valueType: "ENUM", displayName: "Wi-Fi", groupDisplayName: null, repeatable: false, deprecated: false, options: [{ value: "free_wi_fi", displayName: "Free Wi-Fi" }] },
  { id: "attributes/wheelchair_accessible_entrance", valueType: "BOOL", displayName: "Wheelchair-accessible entrance", groupDisplayName: null, repeatable: false, deprecated: false, options: [] },
];

const input = {
  businessId: "biz_1",
  businessName: "Sharma Hair Studio",
  category: "Salon",
  description: "Family salon with free Wi-Fi.",
  services: [{ name: "Haircut" }],
  candidates,
};

beforeEach(() => generateStructured.mockReset());

describe("suggestAttributeAnswers", () => {
  it("returns the model's answers for the caller to check", async () => {
    generateStructured.mockResolvedValue({
      data: { items: [{ id: "attributes/wi_fi", choices: ["free_wi_fi"], evidence: "free Wi-Fi" }] },
      agentRunId: "run_1",
    });

    const result = await suggestAttributeAnswers(input);

    expect(result).toEqual({
      status: "ok",
      items: [{ id: "attributes/wi_fi", choices: ["free_wi_fi"], evidence: "free Wi-Fi" }],
    });
  });

  it("sends only the owner's own text and the allowed attributes, with the safety rules", async () => {
    generateStructured.mockResolvedValue({ data: { items: [] }, agentRunId: "run_1" });

    await suggestAttributeAnswers(input);

    const call = generateStructured.mock.calls[0][0] as { kind: string; system: string; user: string };
    expect(call.kind).toBe("gbp.attribute_suggestions");
    expect(call.system).toMatch(/never answer "no"/i);
    expect(call.system).toMatch(/word for word/i);
    expect(call.user).toContain("Family salon with free Wi-Fi.");
    expect(call.user).toContain("- attributes/wi_fi | Wi-Fi | pick one: free_wi_fi (Free Wi-Fi)");
    expect(call.user).toContain("- attributes/wheelchair_accessible_entrance | Wheelchair-accessible entrance | yes/no");
  });

  it("reports 'off' when AI is not configured and 'error' for any other failure", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    generateStructured.mockRejectedValueOnce(new LlmNotConfiguredError());
    expect(await suggestAttributeAnswers(input)).toEqual({ status: "off" });

    generateStructured.mockRejectedValueOnce(new Error("boom"));
    expect(await suggestAttributeAnswers(input)).toEqual({ status: "error" });
    jest.restoreAllMocks();
  });
});
