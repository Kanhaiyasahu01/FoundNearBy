import { isCriticalActionType } from "@/server/automation/policy";
import { ACTION_TYPE_LABEL } from "@/server/dashboard/recent-actions-model";
import type { ActionView } from "@/server/actions/store";
import { buildReadyRows, tierOf } from "@/server/ready/ready-model";

const website = (over: Partial<ActionView> = {}): ActionView => ({
  id: "act_website_1",
  kind: "website_generate",
  status: "AWAITING_APPROVAL",
  field: null,
  value: "",
  current: null,
  reviewerDisplayName: null,
  starRating: null,
  proposedBy: null,
  imageUrl: null,
  photoMediaName: null,
  needsPhoto: false,
  photoHint: null,
  heldNote: null,
  topic: null,
  postFacts: [],
  button: null,
  scheduledFor: null,
  title: "Build your website for Sunrise Medical",
  detail: "You do not have a website yet.",
  lastError: null,
  isTestData: false,
  autoApproved: false,
  ownerAcknowledgedAt: null,
  createdAt: new Date("2026-12-10T08:00:00Z"),
  submittedAt: null,
  verifiedAt: null,
  ...over,
});

describe("a website build on the approval spine", () => {
  it("can never be auto-approved: it spends AI credits and publishes a public page", () => {
    expect(isCriticalActionType("WEBSITE_GENERATE")).toBe(true);
  });

  it("has an owner-facing label, never the raw enum", () => {
    expect(ACTION_TYPE_LABEL.WEBSITE_GENERATE).toBe("Website");
  });

  it("is a careful item in Ready, with a plain row", () => {
    expect(tierOf({ kind: "website_generate", starRating: null })).toBe("careful");
    const [row] = buildReadyRows([website()], "Asia/Kolkata");
    expect(row).toMatchObject({
      id: "act_website_1",
      kind: "website_generate",
      title: "Build your website",
      tier: "careful",
      goesLive: null,
    });
    expect(row.preview).toContain("Nothing goes live until you approve");
  });

  it("shows the owner's own note as the preview when there is one", () => {
    const [row] = buildReadyRows([website({ value: "Show our menu" })], "Asia/Kolkata");
    expect(row.preview).toBe("Your note: Show our menu");
  });
});
