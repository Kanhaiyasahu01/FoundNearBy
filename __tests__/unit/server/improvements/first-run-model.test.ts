import { buildAutomationSwitches, shouldShowFirstRun } from "@/server/improvements/first-run-model";

const open = { dismissed: false, googleAllowed: true, aiOn: true };

describe("shouldShowFirstRun: the automation card on Home", () => {
  it("shows until the owner closes it", () => {
    expect(shouldShowFirstRun(open)).toBe(true);
    expect(shouldShowFirstRun({ ...open, dismissed: true })).toBe(false);
  });

  it("stays away when a switch could not start anything", () => {
    expect(shouldShowFirstRun({ ...open, googleAllowed: false })).toBe(false);
    expect(shouldShowFirstRun({ ...open, aiOn: false })).toBe(false);
  });
});

describe("buildAutomationSwitches", () => {
  const state = { repliesOn: false, postsOn: false, improvementsOn: true, websiteOn: true, promosOn: true };

  it("lists every automation with its real state; the daily check is always on", () => {
    expect(buildAutomationSwitches(state).map((s) => [s.key, s.on])).toEqual([
      ["replies", false],
      ["promos", true],
      ["posts", false],
      ["improvements", true],
      ["website", true],
      ["check", true],
    ]);
  });

  it("leaves posts out when the connection cannot post", () => {
    expect(buildAutomationSwitches({ ...state, postsOn: null }).map((s) => s.key)).not.toContain("posts");
  });
});
