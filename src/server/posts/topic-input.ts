import {
  postEventSchema,
  postOfferSchema,
  type PostEvent,
  type PostOffer,
} from "@/server/posts/payload";
import type { PostTopic } from "@/server/posts/topic";

/** How far ahead an event or offer may start (Google allows about a year). */
const MAX_DAYS_AHEAD = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

export type PostTopicInput =
  | {
      ok: true;
      topicType: PostTopic;
      event: PostEvent | null;
      offer: PostOffer | null;
    }
  | { ok: false; error: string };

function text(form: FormData, key: string): string {
  const raw = form.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

/**
 * Read the composer's optional "Offer or event" section. Everything comes from
 * what the owner typed (an agent never fills these in). Dates are checked here,
 * not in the stored schema, because "not in the past" depends on today. A
 * start one day back is tolerated: the browser's date is local, the server's is
 * UTC.
 */
export function readPostTopic(form: FormData, now = new Date()): PostTopicInput {
  const topic = text(form, "topic").toLowerCase();
  if (topic !== "offer" && topic !== "event") {
    return { ok: true, topicType: "STANDARD", event: null, offer: null };
  }

  const event = postEventSchema.safeParse({
    title: text(form, "eventTitle"),
    startDate: text(form, "eventStartDate"),
    startTime: text(form, "eventStartTime"),
    endDate: text(form, "eventEndDate"),
    endTime: text(form, "eventEndTime"),
  });
  if (!event.success) {
    return {
      ok: false,
      error: event.error.issues[0]?.message ?? "Check the title and dates",
    };
  }

  const earliest = new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10);
  const latest = new Date(now.getTime() + MAX_DAYS_AHEAD * DAY_MS)
    .toISOString()
    .slice(0, 10);
  if (event.data.startDate < earliest) {
    return { ok: false, error: "The start date is in the past" };
  }
  if (event.data.startDate > latest) {
    return { ok: false, error: "Pick a start date within the next year" };
  }

  if (topic === "event") {
    return { ok: true, topicType: "EVENT", event: event.data, offer: null };
  }

  const offer = postOfferSchema.safeParse({
    couponCode: text(form, "offerCode"),
    redeemUrl: text(form, "offerUrl"),
    terms: text(form, "offerTerms"),
  });
  if (!offer.success) {
    return {
      ok: false,
      error: offer.error.issues[0]?.message ?? "Check the offer details",
    };
  }
  return { ok: true, topicType: "OFFER", event: event.data, offer: offer.data };
}
