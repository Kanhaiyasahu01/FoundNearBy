import type { AttentionItem } from "@/server/attention/feed";
import { countNeedsYou, needsYouRows } from "@/server/attention/needs-count";
import {
  PHOTO_TASK_IDS,
  pickPhotoRequest,
  postPhotoHint,
  postWantsPhoto,
  withProfilePhotoRequest,
} from "@/server/attention/photo-request";

const NOW = new Date("2026-11-26T10:00:00.000Z");

function item(kind: AttentionItem["kind"], priority: number, id = kind): AttentionItem {
  return {
    id,
    kind,
    title: kind,
    detail: "",
    href: "/x",
    priority,
    status: "AWAITING_APPROVAL",
    statusLabel: "",
    starRating: null,
    createdAt: NOW,
  };
}

const task = { id: "photo_count", title: "You have plenty of photos", detail: "Your profile has 4 photos.", href: "/tools/photos" };

describe("postWantsPhoto", () => {
  it("is true only for a post that asked for a photo and still has none", () => {
    expect(postWantsPhoto("GBP_LOCAL_POST", { photoWanted: true })).toBe(true);
    expect(postWantsPhoto("GBP_LOCAL_POST", { photoWanted: true, imageUrl: "https://img.example/a.jpg" })).toBe(false);
    expect(postWantsPhoto("GBP_LOCAL_POST", { photoWanted: true, photoMediaName: "accounts/1/media/2" })).toBe(false);
    expect(postWantsPhoto("GBP_LOCAL_POST", { summary: "Hi" })).toBe(false);
    expect(postWantsPhoto("GBP_REVIEW_REPLY", { photoWanted: true })).toBe(false);
    expect(postWantsPhoto("GBP_LOCAL_POST", null)).toBe(false);
    expect(postWantsPhoto("GBP_LOCAL_POST", [])).toBe(false);
  });

  it("reads the hint the agent gave, trimmed and short", () => {
    expect(postPhotoHint({ photoHint: "  diwali offer " })).toBe("diwali offer");
    expect(postPhotoHint({ photoHint: "x".repeat(200) })).toHaveLength(60);
    expect(postPhotoHint({ photoHint: "" })).toBeNull();
    expect(postPhotoHint(null)).toBeNull();
  });
});

describe("pickPhotoRequest", () => {
  it("asks about the waiting post first, because the owner can finish it in one step", () => {
    const request = pickPhotoRequest({ post: { actionId: "act_9", hint: "diwali offer" }, profileTask: task });
    expect(request).toMatchObject({ source: "post", href: "/actions/act_9" });
    expect(request?.detail).toContain("diwali offer");
  });

  it("otherwise asks for a photo of the business when the profile's photo task is open", () => {
    expect(pickPhotoRequest({ post: null, profileTask: task })).toMatchObject({
      source: "profile",
      href: "/tools/photos",
      title: "Add more photos of your business",
    });
  });

  it("asks for nothing when no photo is wanted", () => {
    expect(pickPhotoRequest({ post: null, profileTask: null })).toBeNull();
  });

  it("knows which score tasks are photo tasks", () => {
    // A stale profile is asked by the weekly "Add a photo" habit, so it is not asked a second time here.
    expect(PHOTO_TASK_IDS).toEqual(["photo_count"]);
  });
});

describe("withProfilePhotoRequest", () => {
  it("adds one photo row in its place among the urgent ones", () => {
    const out = withProfilePhotoRequest([item("failed", 10), item("ask_reviews", 30)], "biz_1", task, NOW);
    expect(out.map((row) => row.kind)).toEqual(["failed", "ask_reviews", "add_photo"]);
    expect(out.find((row) => row.kind === "add_photo")).toMatchObject({ title: "Add more photos of your business", href: "/tools/photos" });
  });

  it("never adds a second one: a waiting post's request is already there", () => {
    const items = [item("add_photo", 25)];
    expect(withProfilePhotoRequest(items, "biz_1", task, NOW)).toEqual(items);
  });

  it("changes nothing when the profile has no open photo task", () => {
    const items = [item("failed", 10)];
    expect(withProfilePhotoRequest(items, "biz_1", null, NOW)).toEqual(items);
  });
});

describe("the Home count", () => {
  it("counts the prepared items plus every non-approval row, each once", () => {
    const rows = [item("failed", 10), item("awaiting_approval", 40), item("low_star_review", 20), item("add_photo", 25), item("new_enquiries", 15)];
    expect(needsYouRows(rows).map((row) => row.kind)).toEqual(["failed", "add_photo", "new_enquiries"]);
    // 4 prepared items (they include the approvals) + 3 other rows.
    expect(countNeedsYou(4, rows)).toBe(7);
  });

  it("is zero when nothing waits", () => {
    expect(countNeedsYou(0, [])).toBe(0);
  });
});
