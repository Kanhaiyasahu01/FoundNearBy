# Enquiry capture

**Purpose:** let a local business capture enquiries without a website — a public
share page (call / WhatsApp / form), an owner inbox, and honest reporting.
A WhatsApp tap is interest only; only a form submit with consent creates a
`Lead`.

**Code:** `src/server/enquiries/` (domain + actions),
`src/components/enquiry/`, guest routes `/c/[token]` and `/c/[token]/wa`,
owner Tools page `/tools/enquiries`. Decision: [ADR 0019](../decisions/0019-enquiry-capture.md).

## How it works

```mermaid
flowchart LR
  share[Owner shares /c/token] --> page[Public page]
  page -->|Call| tel[tel: link]
  page -->|WhatsApp| waRoute["/c/token/wa"]
  waRoute -->|count click| clicks[EnquiryClickDaily]
  waRoute -->|302| wame[wa.me]
  page -->|Form + consent| lead[Lead NEW]
  lead --> inbox[Owner inbox]
  inbox --> reports[Reports Enquiries card]
```

1. Owner turns on the page at **Tools → Enquiries**. `enableEnquiryLink` upserts
   one `EnquiryLink` per business (token sticks across disable/enable).
2. Guest opens `/c/{token}` (outside the app shell). One nested query loads the
   enabled link + business name/category/services + primary location phone /
   WhatsApp. Disabled or unknown → 404.
3. **Call** is a `tel:` link. **WhatsApp** goes through `/c/{token}/wa`, which
   upserts today's `EnquiryClickDaily` then 302s to `wa.me`. No `Lead` is
   created.
4. **Form** is server-rendered with a signed `formToken` (HMAC from
   `AUTH_SECRET`), a honeypot, and a required consent checkbox. Submit validates
   with Zod (`enquiryFormSchema`), re-checks spam, then `createLead`. Success and
   most spam denials redirect to `?sent=1` so bots learn nothing.
5. Inbox lists newest leads (bounded). Status and delete are tenant-scoped
   (`updateMany` / `deleteMany` with `businessId`). Owner can Call / WhatsApp
   the customer.
6. Home **Needs you** includes a synthetic `new_enquiries` item when `Lead`
   status `NEW` count &gt; 0 (one extra query beside actions). Reports adds an
   Enquiries card (form counts by status + WhatsApp tap sum for the range).
7. `pilot.daily` calls `pruneOldLeads(businessId)` (12-month retention,
   scoped to that business — never a cross-tenant sweep).

## Trust and honesty

- Public token is the only authority on guest routes; never a business id from
  the client.
- Owner mutations use `requireRole` + `getWorkspace()`; client-sent lead ids are
  never proof of access.
- Consent is stored (`consentAt`). No email is collected on the public page.
- WhatsApp clicks ≠ leads. Copy and Reports say so.
- Phone / message text are never logged (errors log `error.name` only).

## Failure modes

| Case | Behaviour |
| --- | --- |
| Unknown / disabled token | 404 on page and `/wa` |
| No WhatsApp on profile | WhatsApp button omitted; `/wa` → 404 |
| Honeypot / bad / fresh / stale form token | Redirect to thank-you (neutral) |
| Same phone same UTC day | Reuse existing lead (`created: false`); a different message is merged into it (bounded, `mergeLeadMessage`) and a CONTACTED lead goes back to NEW; an identical repeat is ignored |
| &gt; 30 creates / business / hour | Cap; honest "too many enquiries, call or WhatsApp instead" error (never a fake "sent"); logs `enquiry.hourly_cap_hit` (no PII) |
| Service not on the business list | Soft form error |
| `AUTH_SECRET` missing | Form token issue/check throws (form must not run) |

## DB round-trips (fixed)

| Path | Queries |
| --- | --- |
| Public page | 1 (`enquiryLink` + nested business) |
| WhatsApp click | 1 load + 1 upsert |
| Form create (happy) | 1 page + 2 parallel (hour count + dedupe) + 1 create |
| Owner inbox | 1 session/workspace + 2 parallel (link + leads) |
| Attention feed | 2 parallel (actions + one `aggregate`: NEW count + oldest arrival) |
| Same-day repeat submit | + 1 read + at most 1 update (follow-up merge) |
| Reports enquiry stats | 2 parallel (`groupBy` + click sum) |

## Tests

| Suite | Covers |
| --- | --- |
| `unit/server/enquiries/*` | form token ages, spam decisions, dedupe key, wa.me URLs, Zod payload |
| `unit/server/attention/feed` | `new_enquiries` ranking |
| `integration/db/enquiry-capture` | enable/disable, create + dedupe, tenant status, WA clicks ≠ leads, prune |
| `smoke/guest` | `/tools/enquiries` guest redirect; unknown `/c/…` and `/c/…/wa` → 404 |

## Known gaps

- No email / push notification when a lead arrives (needs a notifications
  provider).
- No multi-location enquiry pages; one primary location’s phone / WhatsApp.
- Public page is noindex but not rate-limited at the edge beyond the hourly
  create cap. The cap is per business, so a bot that passes the token and
  honeypot can still fill it and block real customers for the hour (they get
  an honest error). A per-IP limit is planned.
- WhatsApp tap counts can be inflated by link prefetchers/crawlers (GET with a
  side effect); they are an interest signal only.
- `/c/[token]` sets `export const instant = false` so a missing token can return
  a real HTTP 404 (Suspense would stream 200). Form token still streams behind
  a local Suspense + `connection()`.
