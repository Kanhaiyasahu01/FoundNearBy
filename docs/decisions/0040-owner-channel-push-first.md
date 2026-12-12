# 0040: The owner message channel is built push first, on an in-app notification table

Status: proposed (2026-11-25), amends [0039](./0039-owner-updates-email-first.md). Not accepted until the owner
confirms the order and says "build".

## Context
[0039](./0039-owner-updates-email-first.md) chose email first, with WhatsApp as a second adapter, for the weekly
update and monthly report. Since then the owner asked for a channel that works for signed-in users at no cost, to
tell them "new tasks are waiting for you" (the Ready for your OK list), and said email and WhatsApp can come later.
Browser push needs no paid vendor and no sending domain; email needs a provider, a verified domain and a stop link;
WhatsApp needs template approval and a paid business account.

## Decision
- One **Notification table** is the base: a row per thing the owner should hear about (business, user, kind, a
  dedupe key, title, body, link, created, read). It drives an **in-app inbox and badge** that work on every device,
  including iPhones that never install the app.
- **Web push is an adapter on top** (the Web Push standard with VAPID keys, no vendor). **Email** (the owner-updates
  channel of 0039) and **WhatsApp** are later adapters on the same table. 0039's content and send-log design stand;
  only the order of the channels changes.
- Kinds reuse `AttentionKind` (`src/server/attention/feed.ts`) so "needs you" has one definition.
- Notifications are raised from the worker, batched into a digest ("3 things are ready for your OK"), deduped per
  business, kind and period, and held for quiet hours in the business time zone.
- A notification **only opens the right screen**. Nothing is approved from a notification: under
  [0027](./0027-critical-changes-always-ask.md) the owner sees the exact text first.
- The text carries counts and plain words only: no review text, customer names or contact details (a lock screen is
  public).

## Options considered
- Email first (0039): proven the same day with a provider, but needs a key, a verified domain and a stop link, and
  owners rarely open email for approvals.
- A hosted push vendor (OneSignal and similar): quicker UI, but adds a vendor and sends our user data out; the
  reported free web push limits (10,000 subscribers per send) are not confirmed.
- In-app only: works everywhere but does not reach an owner who has not opened the app.

## Consequences
Easier: free; one table feeds inbox, push, email and WhatsApp; the Ready list becomes reachable without opening the app.
Harder: push needs HTTPS and a hosted app (there is no hosting yet), iPhones only get push after the app is added to
the home screen and the owner taps a button, a "Don't allow" on iOS cannot be re-asked, and delivery is best-effort,
so the in-app badge stays the source of truth. Reversible: adapters can be added or removed without changing the table.
