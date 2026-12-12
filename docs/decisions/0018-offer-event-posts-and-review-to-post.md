# 0018. Offer and event posts, and sharing a review as a post

Status: Accepted
Date: 2026-11-16

## Context

Google local posts have three topics: `STANDARD`, `EVENT` and `OFFER`. Events and
offers must carry a title and a start/end schedule; offers may add a coupon
code, a redeem link and terms. A leading competitor and OpenGMB both offer these, and OpenGMB
has rules for them. Owners also want to reuse a happy review as a post. Both
touch brand-impacting copy and claims, so the rules about invented facts and
approval apply in full ([security-and-side-effects](../../.cursor/rules/security-and-side-effects.mdc)).

## Decision

1. **Extend the GBP contract first.** New capability `postEvents`;
   `GbpLocalPostTopic` is `STANDARD | EVENT | OFFER`; `GbpLocalPostCreate` and
   `GbpLocalPost` carry `event` and `offer` (domain shapes, `YYYY-MM-DD` and
   `HH:mm` strings). The wire client maps to Google's `event.schedule` and
   `offer`. A backend that cannot do it throws `GbpUnsupportedError`; the apply
   job fails the action instead of posting a plain update.
2. **Owner-typed facts only.** The composer's "Offer or event" section is a
   server-rendered `<details>` form. Title, dates, coupon, link and terms come
   from what the owner typed; **Write with AI refuses non-update posts**, so a
   model never invents an offer, price or date. Offers and events do not repeat.
3. **Frozen with the text.** `topicType`, `event` and `offer` live in the
   proposal and the approved snapshot; the approval page lists them as labelled
   facts. Verify needs the read-back to be the same topic with the same title.
4. **Guardrails by topic.** A new `"offer"` guardrail subject lets an offer's
   text talk about the promotion (the general "no promo" rule is skipped), while
   every other rule (phone, URL, hashtag, healthcare and legal packs) still runs.
   Plain updates and events keep the promo rule.
5. **Review to post is deterministic.** `buildReviewSpotlight` quotes the
   customer's words whole (no model, no rewording) with their public name, for 4
   and 5 star reviews with a comment of at most 500 characters. It never
   shortens a quote. The server reads the review from the owner's own action
   (tenant scoped), not from the form. Healthcare and legal listings are refused.
   The draft goes through the normal approval spine; a double click opens the
   same draft (batch idempotency key `review-<actionId>`).

## Consequences

- Dates are wall-clock (Google stores no timezone). Start dates are checked
  against the server's UTC today with one day of slack, within a year ahead.
- Quoting a review on Google is the owner's call and still needs approval; the
  platform may also have its own terms for reusing reviews.
- Not built: offer automation (auto-created offers), images required for
  offers, editing an event's dates after approval, a "who is this review from"
  consent flow. Revisit when owners ask.
