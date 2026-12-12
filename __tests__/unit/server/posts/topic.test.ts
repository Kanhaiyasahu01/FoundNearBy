/**
 * @jest-environment node
 */
import { describePostFacts, guardSubjectFor } from "@/server/posts/topic";

const event = {
  title: "Diwali sale",
  startDate: "2026-11-20",
  startTime: "18:00",
  endDate: "2026-11-22",
  endTime: null,
};

describe("guardSubjectFor", () => {
  it("lets only offers talk about a promotion", () => {
    expect(guardSubjectFor("OFFER")).toBe("offer");
    expect(guardSubjectFor("EVENT")).toBe("post");
    expect(guardSubjectFor("STANDARD")).toBe("post");
  });
});

describe("describePostFacts", () => {
  it("is empty for a plain update", () => {
    expect(
      describePostFacts({ topicType: "STANDARD", event: null, offer: null })
    ).toEqual([]);
  });

  it("labels event title and dates", () => {
    const facts = describePostFacts({ topicType: "EVENT", event, offer: null });
    expect(facts.map((f) => f.label)).toEqual(["Event title", "Starts", "Ends"]);
    expect(facts[1].value).toContain("2026");
    expect(facts[1].value).toContain("18:00");
    expect(facts[2].value).not.toContain(":");
  });

  it("adds only the offer details the owner typed", () => {
    const facts = describePostFacts({
      topicType: "OFFER",
      event,
      offer: { couponCode: "DIWALI10", redeemUrl: null, terms: null },
    });
    expect(facts.map((f) => f.label)).toEqual([
      "Offer title",
      "Starts",
      "Ends",
      "Coupon code",
    ]);
  });
});
