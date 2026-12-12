import { matchesUnreviewedAgentActivity } from "@/server/actions/agent-activity";

describe("matchesUnreviewedAgentActivity", () => {
  it("counts only auto-approved SUBMITTED/VERIFIED without owner ack", () => {
    expect(
      matchesUnreviewedAgentActivity({
        autoApproved: true,
        ownerAcknowledgedAt: null,
        status: "VERIFIED",
      })
    ).toBe(true);
    expect(
      matchesUnreviewedAgentActivity({
        autoApproved: true,
        ownerAcknowledgedAt: null,
        status: "SUBMITTED",
      })
    ).toBe(true);
  });

  it("excludes awaiting approval, human-approved, and acknowledged rows", () => {
    expect(
      matchesUnreviewedAgentActivity({
        autoApproved: true,
        ownerAcknowledgedAt: null,
        status: "AWAITING_APPROVAL",
      })
    ).toBe(false);
    expect(
      matchesUnreviewedAgentActivity({
        autoApproved: false,
        ownerAcknowledgedAt: null,
        status: "VERIFIED",
      })
    ).toBe(false);
    expect(
      matchesUnreviewedAgentActivity({
        autoApproved: true,
        ownerAcknowledgedAt: new Date("2026-01-01"),
        status: "VERIFIED",
      })
    ).toBe(false);
  });
});
