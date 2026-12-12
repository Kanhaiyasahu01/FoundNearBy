# 0039: Owner updates go out by email first, through an adapter

Status: accepted (2026-11-25)

## Context
Owners rarely open the app. A leading competitor's strongest feature is a recurring message that shows the work done.
The owner asked for "your choice of email or WhatsApp".

## Decision
- Build the update content and drawing once, channel-free (`buildUpdate`, then `renderUpdate`).
- Deliver by **email first** through a sender adapter, the same pattern as the Google provider: one
  interface, a real provider chosen by environment, and a recorded SKIPPED when none is configured.
- **WhatsApp follows** the same view as a second adapter. It needs template approval from Meta and a
  paid business account, so it is later, not blocked on by email.
- Weeks and months are complete periods in the business's time zone, so numbers are final enough and the
  period key is stable (a send log with a unique business, kind and period makes the send once-only).
- The email carries counts and plain words only, never customer review text or personal details.

## Options considered
- WhatsApp first: higher open rate, but template approval, cost per message and a business-account
  setup make it slow to prove. Email can be proven the same day.
- An in-app digest only: owners do not open the app, which is the gap.

## Consequences
Easier: a second channel is one adapter; the preview is the real email. Harder: email needs a
provider, a verified sending domain and a signed stop link before the first real send; the provider and
the key are the owner's to supply. Reversible: the channel and provider can change without touching content.
