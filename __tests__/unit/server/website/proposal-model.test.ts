import {
  SETTLE_GRACE_DAYS,
  decideWebsiteProposal,
  type WebsiteProposalContext,
} from "@/server/website/proposal-model";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-10T08:00:00Z");

/** A business that should be offered a website: connected 4 days ago, nothing in the way. */
function base(overrides: Partial<WebsiteProposalContext> = {}): WebsiteProposalContext {
  return {
    enabled: true,
    delayDays: 3,
    siteExists: false,
    listingHasWebsite: false,
    ownerHasWebsite: false,
    clockStart: new Date(NOW.getTime() - 4 * DAY),
    googleWorkSettled: true,
    waiting: 2,
    hasOpenProposal: false,
    lastDismissedAt: null,
    lastApprovedAt: null,
    ...overrides,
  };
}

describe("decideWebsiteProposal", () => {
  it("proposes when every clause holds", () => {
    expect(decideWebsiteProposal(base(), NOW)).toEqual({ propose: true });
  });

  it.each([
    ["off", { enabled: false }],
    ["site_exists", { siteExists: true }],
    ["has_website", { listingHasWebsite: true }],
    ["has_website", { ownerHasWebsite: true }],
    ["already_open", { hasOpenProposal: true }],
  ] as const)("says %s and does not propose", (reason, overrides) => {
    expect(decideWebsiteProposal(base(overrides), NOW)).toEqual({ propose: false, reason });
  });

  describe("the wait", () => {
    it("is too early just before the delay ends and proposes right at it", () => {
      const justBefore = base({ clockStart: new Date(NOW.getTime() - 3 * DAY + 1) });
      expect(decideWebsiteProposal(justBefore, NOW)).toEqual({ propose: false, reason: "too_early" });
      const exactly = base({ clockStart: new Date(NOW.getTime() - 3 * DAY) });
      expect(decideWebsiteProposal(exactly, NOW)).toEqual({ propose: true });
    });

    it("follows the owner's choice of 2 or 5 days", () => {
      const clockStart = new Date(NOW.getTime() - 2 * DAY);
      expect(decideWebsiteProposal(base({ clockStart, delayDays: 2 }), NOW)).toEqual({ propose: true });
      expect(decideWebsiteProposal(base({ clockStart, delayDays: 5 }), NOW)).toEqual({ propose: false, reason: "too_early" });
    });
  });

  describe("the Google work", () => {
    it("holds the suggestion back while the first improvements are not prepared", () => {
      expect(decideWebsiteProposal(base({ googleWorkSettled: false }), NOW)).toEqual({
        propose: false,
        reason: "google_work_pending",
      });
    });

    it("stops holding it after the grace, so a stuck queue cannot block the website for ever", () => {
      const pastGrace = base({
        googleWorkSettled: false,
        clockStart: new Date(NOW.getTime() - (3 + SETTLE_GRACE_DAYS) * DAY),
      });
      expect(decideWebsiteProposal(pastGrace, NOW)).toEqual({ propose: true });
      const insideGrace = base({
        googleWorkSettled: false,
        clockStart: new Date(NOW.getTime() - (3 + SETTLE_GRACE_DAYS) * DAY + 1),
      });
      expect(decideWebsiteProposal(insideGrace, NOW)).toEqual({ propose: false, reason: "google_work_pending" });
    });
  });

  describe("a crowded list", () => {
    it("waits at 10 items and goes ahead at 9", () => {
      expect(decideWebsiteProposal(base({ waiting: 10 }), NOW)).toEqual({ propose: false, reason: "owner_busy" });
      expect(decideWebsiteProposal(base({ waiting: 9 }), NOW)).toEqual({ propose: true });
    });

    it("still waits after the grace: the list rule never expires", () => {
      const old = base({ waiting: 14, googleWorkSettled: false, clockStart: new Date(NOW.getTime() - 30 * DAY) });
      expect(decideWebsiteProposal(old, NOW)).toEqual({ propose: false, reason: "owner_busy" });
    });
  });

  describe("rests", () => {
    it("rests 30 days after a 'not now'", () => {
      const at = (days: number) => base({ lastDismissedAt: new Date(NOW.getTime() - days * DAY) });
      expect(decideWebsiteProposal(at(29), NOW)).toEqual({ propose: false, reason: "recently_dismissed" });
      expect(decideWebsiteProposal(at(30), NOW)).toEqual({ propose: true });
    });

    it("rests 90 days after an approval", () => {
      const at = (days: number) => base({ lastApprovedAt: new Date(NOW.getTime() - days * DAY) });
      expect(decideWebsiteProposal(at(89), NOW)).toEqual({ propose: false, reason: "recently_approved" });
      expect(decideWebsiteProposal(at(90), NOW)).toEqual({ propose: true });
    });
  });

  it("never looks at whether the Google listing is verified: the website is not a Google feature", () => {
    // The context has no verification field at all, so an unverified business gets the same answer.
    expect(Object.keys(base())).not.toEqual(expect.arrayContaining(["listingVerified"]));
    expect(decideWebsiteProposal(base(), NOW)).toEqual({ propose: true });
  });
});
