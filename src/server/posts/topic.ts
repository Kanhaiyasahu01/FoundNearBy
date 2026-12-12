import type { GuardrailSubject } from "@/server/guardrails";
import type { PostEvent, PostOffer } from "@/server/posts/payload";

/** Post topic as stored on a proposal. */
export type PostTopic = "STANDARD" | "EVENT" | "OFFER";

/** Short owner-facing name for a topic. */
export const POST_TOPIC_LABEL: Record<PostTopic, string> = {
  STANDARD: "Update",
  EVENT: "Event",
  OFFER: "Offer",
};

/**
 * Guardrail subject for a post's text. Only OFFER text may talk about a
 * promotion (that is the point of the post); everything else still applies.
 */
export function guardSubjectFor(topic: PostTopic): GuardrailSubject {
  return topic === "OFFER" ? "offer" : "post";
}

/** One labelled fact shown to the owner at approval (no model, no markup). */
export type PostFact = { label: string; value: string };

function whenLabel(date: string, time: string | null): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return time ? `${day}, ${time}` : day;
}

/**
 * The facts an event or offer carries, as labelled lines for the approval page.
 * Empty for a plain update. Pure so the wording is unit-tested.
 */
export function describePostFacts(post: {
  topicType: PostTopic;
  event: PostEvent | null;
  offer: PostOffer | null;
}): PostFact[] {
  if (post.topicType === "STANDARD" || !post.event) return [];
  const facts: PostFact[] = [
    {
      label: post.topicType === "OFFER" ? "Offer title" : "Event title",
      value: post.event.title,
    },
    {
      label: "Starts",
      value: whenLabel(post.event.startDate, post.event.startTime),
    },
    { label: "Ends", value: whenLabel(post.event.endDate, post.event.endTime) },
  ];
  if (post.topicType === "OFFER" && post.offer) {
    if (post.offer.couponCode) {
      facts.push({ label: "Coupon code", value: post.offer.couponCode });
    }
    if (post.offer.redeemUrl) {
      facts.push({ label: "Redeem link", value: post.offer.redeemUrl });
    }
    if (post.offer.terms) {
      facts.push({ label: "Terms", value: post.offer.terms });
    }
  }
  return facts;
}
