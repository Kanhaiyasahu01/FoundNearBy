/**
 * @jest-environment node
 */
import {
  POST_BUTTONS,
  POST_BUTTON_LABEL,
  buttonAgrees,
  buttonNeedsLink,
  defaultButton,
  effectiveButton,
  parseButtonForm,
} from "@/server/posts/button";
import { approvedLocalPostSchema, localPostPayloadSchema } from "@/server/posts/payload";
import { freezeLocalPost } from "@/server/posts/freeze";

describe("the post buttons", () => {
  it("lists the six buttons Google offers, each with a label, and only Call needs no link", () => {
    expect([...POST_BUTTONS].sort()).toEqual(["BOOK", "CALL", "LEARN_MORE", "ORDER", "SHOP", "SIGN_UP"]);
    for (const button of POST_BUTTONS) expect(POST_BUTTON_LABEL[button]).toBeTruthy();
    expect(POST_BUTTONS.filter((b) => !buttonNeedsLink(b))).toEqual(["CALL"]);
  });

  it("starts a draft with Call when the listing has a phone, otherwise no button", () => {
    expect(defaultButton(true)).toBe("CALL");
    expect(defaultButton(false)).toBeNull();
  });
});

describe("effectiveButton: what a stored post really has", () => {
  it("reads a link with no type as Learn more, the way posts were stored before there were choices", () => {
    expect(effectiveButton({ type: null, url: "https://example.com/menu" })).toEqual({
      type: "LEARN_MORE",
      url: "https://example.com/menu",
    });
  });

  it("gives Call no link, and no button when there is neither a type nor a link", () => {
    expect(effectiveButton({ type: "CALL", url: "https://example.com" })).toEqual({ type: "CALL", url: null });
    expect(effectiveButton({ type: null, url: null })).toBeNull();
    expect(effectiveButton({})).toBeNull();
  });

  it("keeps a chosen type with its link", () => {
    expect(effectiveButton({ type: "BOOK", url: " https://example.com/book " })).toEqual({
      type: "BOOK",
      url: "https://example.com/book",
    });
  });
});

describe("buttonAgrees", () => {
  it("accepts Call without a link and every other button with one, and refuses the opposite", () => {
    expect(buttonAgrees({ type: "CALL", url: null })).toBe(true);
    expect(buttonAgrees({ type: "CALL", url: "https://x.com" })).toBe(false);
    expect(buttonAgrees({ type: "BOOK", url: "https://x.com" })).toBe(true);
    expect(buttonAgrees({ type: "BOOK", url: null })).toBe(false);
    expect(buttonAgrees({ type: null, url: null })).toBe(true);
  });
});

describe("parseButtonForm: what the owner types becomes a button or a message", () => {
  const base = { topicType: "STANDARD" as const, hasPhone: true };

  it("treats a link with no choice as Learn more, as the old single field did", () => {
    expect(parseButtonForm({ ...base, rawType: "NONE", rawUrl: "https://x.com/a" })).toEqual({
      ok: true,
      type: "LEARN_MORE",
      url: "https://x.com/a",
    });
    expect(parseButtonForm({ ...base, rawType: "", rawUrl: "" })).toEqual({ ok: true, type: null, url: null });
  });

  it("takes Call without a link and ignores a link typed with it", () => {
    expect(parseButtonForm({ ...base, rawType: "CALL", rawUrl: "https://x.com" })).toEqual({
      ok: true,
      type: "CALL",
      url: null,
    });
  });

  it("refuses Call when the listing has no phone number", () => {
    const result = parseButtonForm({ ...base, hasPhone: false, rawType: "CALL", rawUrl: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/phone number/);
  });

  it("asks for a link when the button needs one, and refuses an unknown button", () => {
    const result = parseButtonForm({ ...base, rawType: "BOOK", rawUrl: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Book/);
    expect(parseButtonForm({ ...base, rawType: "HACK", rawUrl: "https://x.com" }).ok).toBe(false);
  });

  it("gives an offer post no button, because Google ignores it", () => {
    expect(parseButtonForm({ ...base, topicType: "OFFER", rawType: "BOOK", rawUrl: "https://x.com" })).toEqual({
      ok: true,
      type: null,
      url: null,
    });
  });
});

describe("stored posts and the button", () => {
  const post = { summary: "Fresh monsoon menu.", topicType: "STANDARD", imageUrl: null, scheduledFor: null };

  it("an older proposal with only a link still parses and freezes as Learn more", () => {
    const proposal = { ...post, callToActionUrl: "https://example.com/menu" };
    expect(localPostPayloadSchema.safeParse(proposal).success).toBe(true);
    const frozen = freezeLocalPost(proposal, null, "general");
    expect(frozen.ok && frozen.approved.callToActionType).toBe("LEARN_MORE");
    expect(frozen.ok && frozen.approved.callToActionUrl).toBe("https://example.com/menu");
  });

  it("refuses a proposal where the button and its link disagree", () => {
    expect(localPostPayloadSchema.safeParse({ ...post, callToActionType: "CALL", callToActionUrl: "https://x.com" }).success).toBe(false);
    expect(localPostPayloadSchema.safeParse({ ...post, callToActionType: "BOOK", callToActionUrl: null }).success).toBe(false);
    expect(localPostPayloadSchema.safeParse({ ...post, callToActionType: "CALL", callToActionUrl: null }).success).toBe(true);
  });

  it("freezes the drafted button, and the owner's choice at approval replaces it (null removes it)", () => {
    const proposal = { ...post, callToActionType: "CALL", callToActionUrl: null };
    const kept = freezeLocalPost(proposal, null, "general");
    expect(kept.ok && kept.approved.callToActionType).toBe("CALL");

    const changed = freezeLocalPost(proposal, null, "general", undefined, { type: "BOOK", url: "https://example.com/book" });
    expect(changed.ok && changed.approved.callToActionType).toBe("BOOK");
    expect(changed.ok && changed.approved.callToActionUrl).toBe("https://example.com/book");

    const removed = freezeLocalPost(proposal, null, "general", undefined, { type: null, url: null });
    expect(removed.ok && removed.approved.callToActionType).toBeNull();
  });

  it("an offer post is frozen with no button", () => {
    const offer = {
      ...post,
      topicType: "OFFER",
      callToActionType: "CALL",
      callToActionUrl: null,
      event: { title: "Diwali sale", startDate: "2026-11-20", startTime: null, endDate: "2026-11-22", endTime: null },
      offer: { couponCode: null, redeemUrl: null, terms: null },
    };
    const frozen = freezeLocalPost(offer, null, "general");
    expect(frozen.ok && frozen.approved.callToActionType).toBeNull();
  });

  it("an approved snapshot from before there were choices still parses", () => {
    const old = { summary: "Hi", callToActionUrl: "https://example.com", topicType: "STANDARD" };
    const parsed = approvedLocalPostSchema.safeParse(old);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.callToActionType).toBeNull();
  });
});
