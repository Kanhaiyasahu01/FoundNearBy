# 0019. Enquiry capture: form leads vs WhatsApp interest

Status: Accepted
Date: 2026-11-17

## Context

The MVP journey needs **Capture** after Improve/Publish: a way for Indian
owners without a website to take calls, WhatsApp chats, and written enquiries
from a QR or bio link. Competitors (a leading competitor, Fly Agent) treat “lead” loosely;
FoundNearBy’s honesty rules forbid inventing outcomes or counting a tap as a
conversion.

## Decision

1. **Opt-in public page** (`EnquiryLink` token → `/c/{token}`), outside the app
   shell, noindex. Disable returns 404 without rotating the token so shared
   links stay sticky when re-enabled.
2. **Only the form creates a `Lead`.** Required consent (`consentAt`), E.164
   phone, optional message/service. WhatsApp button goes through `/c/{token}/wa`
   which increments `EnquiryClickDaily` and redirects to `wa.me` — never a lead.
3. **Spam gates:** honeypot, HMAC form token (`AUTH_SECRET`, min age 3s, max 2h),
   30 creates / business / rolling hour, one lead per phone per business per UTC
   day (`dedupeKey`). Spam denials look like thank-you.
4. **Retention:** prune leads older than 12 months from `pilot.daily`.
5. **Surfaces:** Tools → Enquiries inbox; Home attention `new_enquiries`; Reports
   card separates form counts from WhatsApp taps.

## Consequences

- No notifications until a provider exists; owners must open the inbox.
- Fast human submits under 3s look like bots (acceptable for MVP).
- Real Google / deployment are not required for this feature.

## Alternatives considered

- Count WhatsApp clicks as leads — rejected (dishonest).
- Collect email on the public page — deferred (phone-first India MVP).
- Per-click lead rows for WhatsApp — rejected (noise, no consent).
