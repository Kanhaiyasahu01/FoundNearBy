# Weekly update and monthly report

Owners do not open the app. The biggest gap against a leading competitor is a message that comes to them. This
module builds that message: a short **weekly update** (last complete Monday to Sunday) and a **monthly
report** (last complete calendar month), written from real data in plain words.

**Status:** slice 1 built (content, email drawing, in-app preview). **Nothing is sent yet.** Slice 2
(email sender, schedule, send log, stop link, settings) and WhatsApp come after the owner picks the
provider (see [ADR 0039](../decisions/0039-owner-updates-email-first.md)).

## Where things are

| Piece | File | Notes |
| --- | --- | --- |
| Time windows | `src/server/updates/windows.ts` | Pure. Weeks and months in the **business's own time zone** (from the autopilot config), so a week ends at local Sunday midnight. Each window carries the period before it, a label and a key (`2026-11-16`, `2026-10`) that slice 2 uses to send each period once. |
| Content | `src/server/updates/model.ts` | Pure. `buildUpdate(input)` makes a view: subject, headline, sections, one button. |
| Drawing | `src/server/updates/render.ts` | Pure. HTML (tables, inline styles, 560px) and a plain-text twin. Everything escaped; only http and https links. |
| Data | `src/server/updates/load.ts` | Server only. Reads our own records, reviews, score, and live Google numbers. |
| Preview | `/tools/updates?kind=weekly\|monthly` | Subject, period and send time, then the email in a script-free frame that grows to the email's height (`email-frame.tsx`). Nothing is sent from it. |
| Reports navigation | `src/components/reports/reports-nav.tsx` | One tab strip ("What we did", "Weekly update", "Monthly report") shared by `/tools/reports` and `/tools/updates`. Add a report kind to `REPORT_KINDS` and it shows on every reports screen. The home page has a "Reports" button beside the greeting. |

## Rules the content follows

- **Work is counted by when it was sent** (`submittedAt`, status SUBMITTED or VERIFIED), not when it was
  drafted. Replies, posts, photos, profile changes (profile plus booking links).
- **Customer actions** (calls, direction requests, website clicks) come live from Google, compared with
  the period before. Google's data lags a few days, which is why the windows are complete periods. If
  Google has not shared the numbers, the email says so; it never shows a made-up number.
- **Search phrases** (monthly only) are the last complete month's top phrases from the Performance API,
  read live and never stored (the 30-day storage rule). "Fewer than N" is shown as given.
- **Reviews** come from the synced reviews table. If reviews were never synced the section is left out
  rather than saying "no reviews".
- **Waiting items:** if drafts wait for the owner, the button says "Open FoundNearBy to approve". The
  owner approves every write; the email only points to the queue.
- **Unverified listing:** a short note on how to verify with Google (only Google verifies), with no Google
  numbers and no claims of work done. This keeps the email useful while the verification gate pauses
  Google features, and it never claims work the gate prevented.
- **No fake data in `src/`.** Tests use fixtures; the preview uses the real business.

## Slice 2 (not built yet)

Email sender adapter (records SKIPPED when no provider is set), a send log with a unique key per
business, kind and period, the `pilot.daily` hook, recipients (owner-role members only), a stop link
(signed, one tap, `List-Unsubscribe` headers), a weekly and monthly switch in Automation, and a "Send a
test to me" button. Never send to development accounts by default.

## Tests

`unit/server/updates/windows.test.ts` (week and month edges, year end, February, local midnight, daylight
saving, two zones), `model.test.ts` (every section, missing data, quiet week, unverified), `render.test.ts`
(escaping of hostile names and phrases, unsafe links, preview versus real footer, text twin).
