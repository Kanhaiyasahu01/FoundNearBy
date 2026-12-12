import { ownerMessage } from "@/server/local-intel-app/refusals";

describe("ownerMessage", () => {
  it("shows the exact reason while testing, so the numbers can be checked", () => {
    expect(ownerMessage("live_balance_low", "The account has $0.30 and $0.20 is kept in reserve.", true)).toBe("The account has $0.30 and $0.20 is kept in reserve.");
  });

  it.each(["live_balance_low", "live_balance_unknown", "live_test_budget", "live_paused", "live_not_enabled", "not_available", "daily_cap"])(
    "never shows an owner a budget, balance or cap for %s in production",
    (reason) => {
      const text = ownerMessage(reason, "The account has $0.30 and $0.20 is kept in reserve. daily limit", false);
      expect(text).not.toMatch(/\$|balance|reserve|daily limit|budget|cap/i);
      expect(text.length).toBeGreaterThan(20);
    },
  );

  it("tells an owner plainly when this month's scans are used", () => {
    expect(ownerMessage("scan_limit", "x", false)).toContain("next month");
    expect(ownerMessage("monthly_cap", "x", false)).toContain("next month");
  });

  it("keeps the module's own sentence for problems with what the owner entered", () => {
    expect(ownerMessage("unknown_keyword", "That keyword is not one this business tracks.", false)).toBe("That keyword is not one this business tracks.");
    expect(ownerMessage("already_running", "A scan for this keyword is already in progress.", false)).toBe("A scan for this keyword is already in progress.");
  });
});
