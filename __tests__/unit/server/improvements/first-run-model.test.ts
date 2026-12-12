import { shouldShowFirstRun } from "@/server/improvements/first-run-model";

const open = { postsSaved: false, improvementsSaved: false, googleAllowed: true, aiOn: true };

describe("shouldShowFirstRun: the one-time choice on Home", () => {
  it("shows while nothing was ever chosen, on a verified listing, with the AI on", () => {
    expect(shouldShowFirstRun(open)).toBe(true);
  });

  it("is gone once either automation was saved, by the card or on the Automation page", () => {
    expect(shouldShowFirstRun({ ...open, postsSaved: true })).toBe(false);
    expect(shouldShowFirstRun({ ...open, improvementsSaved: true })).toBe(false);
  });

  it("does not show when a tap could not start anything: unverified listing, or the AI off", () => {
    expect(shouldShowFirstRun({ ...open, googleAllowed: false })).toBe(false);
    expect(shouldShowFirstRun({ ...open, aiOn: false })).toBe(false);
  });
});
