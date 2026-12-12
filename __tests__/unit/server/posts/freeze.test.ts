/**
 * @jest-environment node
 */
import { freezeLocalPost } from "@/server/posts/freeze";

const proposal = {
  summary: "Fresh monsoon menu is here.",
  callToActionUrl: null,
  topicType: "STANDARD",
  imageUrl: "https://res.cloudinary.com/demo/image/upload/menu.jpg",
  scheduledFor: null,
};

describe("freezeLocalPost photo", () => {
  it("freezes the approved photo with the text, even when the owner edits the text", () => {
    const result = freezeLocalPost(proposal, "Edited menu text.", "general");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.approved.summary).toBe("Edited menu text.");
      expect(result.approved.imageUrl).toBe(proposal.imageUrl);
    }
  });

  it("freezes no photo when the proposal has none", () => {
    const result = freezeLocalPost(
      { ...proposal, imageUrl: null },
      null,
      "general"
    );
    expect(result.ok && result.approved.imageUrl).toBeNull();
  });

  it("refuses a proposal whose stored photo link is unsafe", () => {
    const result = freezeLocalPost(
      { ...proposal, imageUrl: "http://example.com/a.jpg" },
      null,
      "general"
    );
    expect(result.ok).toBe(false);
  });
});

describe("freezeLocalPost offers and events", () => {
  const offer = {
    ...proposal,
    topicType: "OFFER",
    event: {
      title: "Diwali sale",
      startDate: "2026-11-20",
      startTime: null,
      endDate: "2026-11-22",
      endTime: null,
    },
    offer: { couponCode: "DIWALI10", redeemUrl: null, terms: null },
  };

  it("freezes topic, dates and offer details with the text", () => {
    const result = freezeLocalPost(offer, "Flat 10% off all week.", "general");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.approved.topicType).toBe("OFFER");
      expect(result.approved.event?.title).toBe("Diwali sale");
      expect(result.approved.offer?.couponCode).toBe("DIWALI10");
    }
  });

  it("lets an offer's text mention the promotion but still blocks a plain post", () => {
    const text = "Get 10% off with code DIWALI10 this week.";
    expect(freezeLocalPost(offer, text, "general").ok).toBe(true);
    const plain = freezeLocalPost(
      { ...proposal, topicType: "STANDARD", event: null, offer: null },
      text,
      "general"
    );
    expect(plain.ok).toBe(false);
  });

  it("refuses an offer that lost its dates", () => {
    expect(
      freezeLocalPost({ ...offer, event: null }, null, "general").ok
    ).toBe(false);
  });
});

describe("freezeLocalPost: the photo chosen on the approval screen", () => {
  const google = "https://lh3.googleusercontent.com/photo-1";
  const NAME = "accounts/1/locations/9/media/m1";

  it("keeps the drafted photo when the screen sends none", () => {
    const result = freezeLocalPost(proposal, null, "general");
    expect(result.ok && result.approved.imageUrl).toBe(proposal.imageUrl);
  });

  it("replaces the drafted photo with the one picked, and keeps its Google name so a fresh address is used when sent", () => {
    const result = freezeLocalPost(proposal, null, "general", { imageUrl: google, photoMediaName: NAME });
    expect(result.ok && result.approved.imageUrl).toBe(google);
    expect(result.ok && result.approved.photoMediaName).toBe(NAME);
  });

  it("removes the photo when the owner clears it, and drops the Google name with it", () => {
    const result = freezeLocalPost({ ...proposal, photoMediaName: NAME }, null, "general", { imageUrl: null, photoMediaName: NAME });
    expect(result.ok && result.approved.imageUrl).toBeNull();
    expect(result.ok && result.approved.photoMediaName).toBeNull();
  });

  it("adds a photo to a draft that needed one", () => {
    const needs = { ...proposal, imageUrl: null, photoWanted: true, photoHint: "diwali offer" };
    const result = freezeLocalPost(needs, null, "general", { imageUrl: "https://res.cloudinary.com/demo/image/upload/diwali.jpg", photoMediaName: null });
    expect(result.ok && result.approved.imageUrl).toBe("https://res.cloudinary.com/demo/image/upload/diwali.jpg");
  });

  it("refuses a photo address that is not https", () => {
    expect(freezeLocalPost(proposal, null, "general", { imageUrl: "http://insecure.example/p.jpg", photoMediaName: null }).ok).toBe(false);
  });
});
