import type { ActionView } from "@/server/actions/store";
import { buildReadyRows, formatGoesLive, nextReadyId, parseSkipped, previewOf, tierOf } from "@/server/ready/ready-model";

const view = (over: Partial<ActionView> & Pick<ActionView, "id" | "kind">): ActionView => ({
  status: "AWAITING_APPROVAL",
  field: null,
  value: "Some text",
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
  title: "Title",
  detail: "Detail",
  lastError: null,
  isTestData: false,
  autoApproved: false,
  ownerAcknowledgedAt: null,
  createdAt: new Date("2026-11-23T08:00:00Z"),
  submittedAt: null,
  verifiedAt: null,
  ...over,
});

describe("tierOf: how much attention, never how much authority", () => {
  it("is careful for any profile change and any reply to an unhappy or unrated customer", () => {
    expect(tierOf({ kind: "profile", starRating: null })).toBe("careful");
    expect(tierOf({ kind: "review_reply", starRating: 2 })).toBe("careful");
    expect(tierOf({ kind: "review_reply", starRating: null })).toBe("careful");
  });

  it("is routine for a post, a photo and a 4 to 5 star reply", () => {
    expect(tierOf({ kind: "local_post", starRating: null })).toBe("routine");
    expect(tierOf({ kind: "media_create", starRating: null })).toBe("routine");
    expect(tierOf({ kind: "review_reply", starRating: 5 })).toBe("routine");
    expect(tierOf({ kind: "review_reply", starRating: 4 })).toBe("routine");
    expect(tierOf({ kind: "review_reply", starRating: 3 })).toBe("careful");
  });
});

describe("previewOf and formatGoesLive", () => {
  it("collapses whitespace and cuts long text with an ellipsis", () => {
    expect(previewOf("  Hello \n\n world  ")).toBe("Hello world");
    const long = previewOf("word ".repeat(80), 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("…")).toBe(true);
  });

  it("shows a post's time in the business's zone, not the server's", () => {
    // 04:30 UTC is 10:00 in India, on a Tuesday (24 Nov 2026).
    expect(formatGoesLive("2026-11-24T04:30:00Z", "Asia/Kolkata")).toBe("Tue 24 Nov, 10:00");
    expect(formatGoesLive(null, "Asia/Kolkata")).toBeNull();
    expect(formatGoesLive("not a date", "Asia/Kolkata")).toBeNull();
  });

  it("shows the DATE, so the two posts of a weekly series do not look like the same time (seen on the real Ready list)", () => {
    // Both are Friday 10:00 in India, one week apart.
    const first = formatGoesLive("2026-11-27T04:30:00.000Z", "Asia/Kolkata");
    const second = formatGoesLive("2026-12-04T04:30:00.000Z", "Asia/Kolkata");
    expect(first).toBe("Fri 27 Nov, 10:00");
    expect(second).toBe("Fri 4 Dec, 10:00");
    expect(first).not.toBe(second);
  });
});

describe("buildReadyRows: one list, in queue order", () => {
  const post = view({ id: "post-1111", kind: "local_post", scheduledFor: "2026-11-24T04:30:00Z", value: "Fresh stock this week", createdAt: new Date("2026-11-22T08:00:00Z") });
  const reply = view({ id: "reply-2222", kind: "review_reply", starRating: 2, reviewerDisplayName: "Asha", value: "Sorry about that", createdAt: new Date("2026-11-23T01:00:00Z") });
  const description = view({
    id: "desc-3333",
    kind: "profile",
    field: "description",
    value: "A longer, clearer description of the shop.",
    createdAt: new Date("2026-11-23T02:00:00Z"),
  });

  it("titles each item for what it is and shows the real text", () => {
    const rows = buildReadyRows([post, reply, description], "Asia/Kolkata");
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId["post-1111"]).toMatchObject({ title: "Post · planned for Tue 24 Nov, 10:00", preview: "Fresh stock this week", tier: "routine" });
    expect(byId["reply-2222"]).toMatchObject({ title: "Reply to Asha (2★)", tier: "careful" });
    expect(byId["desc-3333"]).toMatchObject({ title: "New description", tier: "careful" });
  });

  it("orders by what is due first (a post's slot, else when it was prepared) with stable ties", () => {
    const rows = buildReadyRows([description, reply, post], "Asia/Kolkata");
    // The reply and description were prepared on the 23rd; the post is due on the 24th.
    expect(rows.map((r) => r.id)).toEqual(["reply-2222", "desc-3333", "post-1111"]);
  });
});

describe("nextReadyId and parseSkipped: what comes after a decision", () => {
  const rows = buildReadyRows(
    [
      view({ id: "aaaa1111", kind: "local_post", createdAt: new Date("2026-11-23T01:00:00Z") }),
      view({ id: "bbbb2222", kind: "local_post", createdAt: new Date("2026-11-23T02:00:00Z") }),
      view({ id: "cccc3333", kind: "local_post", createdAt: new Date("2026-11-23T03:00:00Z") }),
    ],
    "Asia/Kolkata"
  );

  it("is the first waiting item that is neither the current one nor skipped", () => {
    expect(nextReadyId(rows, "aaaa1111", [])).toBe("bbbb2222");
    expect(nextReadyId(rows, "aaaa1111", ["bbbb2222"])).toBe("cccc3333");
    expect(nextReadyId(rows, "bbbb2222", [])).toBe("aaaa1111");
  });

  it("is null when nothing else waits, so the queue ends on 'All caught up'", () => {
    expect(nextReadyId(rows, "aaaa1111", ["bbbb2222", "cccc3333"])).toBeNull();
    expect(nextReadyId([], "aaaa1111", [])).toBeNull();
  });

  it("reads only well-formed skipped ids, bounded, from the URL or form", () => {
    expect(parseSkipped("aaaa1111,bbbb2222")).toEqual(["aaaa1111", "bbbb2222"]);
    expect(parseSkipped("aaaa1111,../etc/passwd,x")).toEqual(["aaaa1111"]);
    expect(parseSkipped(undefined)).toEqual([]);
    expect(parseSkipped(["a"])).toEqual([]);
    const many = Array.from({ length: 80 }, (_, i) => `id${String(i).padStart(8, "0")}`).join(",");
    expect(parseSkipped(many)).toHaveLength(40);
  });
});
