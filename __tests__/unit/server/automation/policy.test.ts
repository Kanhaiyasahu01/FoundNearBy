import {
  AutomationMode,
  DEFAULT_AUTOMATION_POLICY,
  isAutoApprove,
  isCriticalActionType,
  parseAutomationPolicy,
} from "@/server/automation/policy";

describe("parseAutomationPolicy", () => {
  it("defaults every type to require approval", () => {
    expect(parseAutomationPolicy(null)).toEqual(DEFAULT_AUTOMATION_POLICY);
    expect(parseAutomationPolicy({})).toEqual(DEFAULT_AUTOMATION_POLICY);
  });

  it("accepts AUTO_APPROVE for review replies only when explicitly set", () => {
    expect(
      parseAutomationPolicy({
        GBP_REVIEW_REPLY: "AUTO_APPROVE",
        GBP_PROFILE_UPDATE: "REQUIRE_APPROVAL",
      })
    ).toEqual({
      GBP_REVIEW_REPLY: AutomationMode.AUTO_APPROVE,
      GBP_PROFILE_UPDATE: AutomationMode.REQUIRE_APPROVAL,
      // Not mentioned in the stored JSON: stays on the safe default.
      GBP_LOCAL_POST: AutomationMode.REQUIRE_APPROVAL,
    });
  });

  it("ignores a stored AUTO_APPROVE for critical types: profile updates and posts always ask", () => {
    // Older settings (and hand-edited ones) may still say AUTO_APPROVE.
    expect(
      parseAutomationPolicy({
        GBP_PROFILE_UPDATE: "AUTO_APPROVE",
        GBP_LOCAL_POST: "AUTO_APPROVE",
        GBP_REVIEW_REPLY: "AUTO_APPROVE",
      })
    ).toEqual({
      GBP_PROFILE_UPDATE: AutomationMode.REQUIRE_APPROVAL,
      GBP_LOCAL_POST: AutomationMode.REQUIRE_APPROVAL,
      GBP_REVIEW_REPLY: AutomationMode.AUTO_APPROVE,
    });
  });

  it("rejects unknown shapes instead of enabling autopilot", () => {
    expect(parseAutomationPolicy({ GBP_REVIEW_REPLY: "ALWAYS" })).toEqual(
      DEFAULT_AUTOMATION_POLICY
    );
  });
});

describe("isAutoApprove", () => {
  it("is true only for listed types on AUTO_APPROVE", () => {
    const policy = {
      ...DEFAULT_AUTOMATION_POLICY,
      GBP_REVIEW_REPLY: AutomationMode.AUTO_APPROVE,
    };
    expect(isAutoApprove(policy, "GBP_REVIEW_REPLY")).toBe(true);
    expect(isAutoApprove(policy, "GBP_PROFILE_UPDATE")).toBe(false);
  });

  it("is never true for a critical type, even for a hand-built policy that says AUTO_APPROVE", () => {
    const forged = {
      GBP_PROFILE_UPDATE: AutomationMode.AUTO_APPROVE,
      GBP_LOCAL_POST: AutomationMode.AUTO_APPROVE,
      GBP_REVIEW_REPLY: AutomationMode.AUTO_APPROVE,
    };
    expect(isAutoApprove(forged, "GBP_PROFILE_UPDATE")).toBe(false);
    expect(isAutoApprove(forged, "GBP_LOCAL_POST")).toBe(false);
    expect(isAutoApprove(forged, "GBP_MEDIA_CREATE")).toBe(false);
  });
});

describe("isCriticalActionType", () => {
  it("treats everything except review replies as critical", () => {
    expect(isCriticalActionType("GBP_PROFILE_UPDATE")).toBe(true);
    expect(isCriticalActionType("GBP_LOCAL_POST")).toBe(true);
    expect(isCriticalActionType("GBP_MEDIA_CREATE")).toBe(true);
    expect(isCriticalActionType("GBP_REVIEW_REPLY")).toBe(false);
  });
});
