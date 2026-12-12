# 0042. Phone, website and opening hours are edited in the app

Status: Accepted (product owner, 2026-11-26: "yes it should be in app"). Amends point 4 of
[ADR 0031](./0031-google-is-the-source-of-truth.md) for these three fields only.
Date: 2026-11-26

## Context

[ADR 0031](./0031-google-is-the-source-of-truth.md) copied a leading competitor's safety line: FoundNearBy never
writes the name, address, phone, website or hours, and the owner edits them on Google. In practice that sends an
owner to a Google page they cannot easily find (the Business Profile manager redirects elsewhere), and it fights
the product goal that after setup the owner only approves and looks. Phone, website and hours are the details owners
change most often (a new number, festival-week hours), and a missing one costs the "Visibility score" points.

## Decision

1. **Phone, website and opening hours are changed in the app**, on the Business page ("Phone, website and
   opening hours"). The owner types the new value; nothing goes to Google yet.
2. **The entry becomes ONE awaiting-approval `GBP_PROFILE_UPDATE` action.** It is validated with the same parsers
   as every other write (`parseFieldValue`), compared with a FRESH read of the listing (so "current" is Google's own,
   and a value Google already shows is refused instead of asking for a no-op approval), and the owner lands on the
   action to tap "Send to Google". That one tap is the approval ([ADR 0027](./0027-critical-changes-always-ask.md)).
3. **It is not saved to the working copy first.** The copy is refreshed from Google before every check (ADR 0031
   point 2), so an unsent edit would be overwritten and its proposal closed under the owner. The copy updates after
   the write, through the normal read-back and sync.
4. **Detection leaves these fields alone.** `gbp.detect` no longer lists phone, website or hours as "checked", so
   it can never close the owner's own proposal because it proposes nothing for them.
5. **Name and address stay on Google.** A wrong change there can get a listing suspended; the page says so and
   links to Google.
6. **The same write path as before.** Applying, the write-order check, the verification gate (ADR 0032) and the
   10-minute read-back (Google is slow to show a change) are unchanged; only the way a proposal starts is new.
7. **The score's fix links move in.** The tasks for phone, website and hours (`edit_contact`) open the editor
   instead of "Fix on Google", and have no "I've done this" because the app itself confirms the change.

## Consequences

- An owner can fix three common score tasks without leaving the app, and still approves every write.
- A newer entry for the same field replaces an older one the owner never sent (existing `saveSuggestions` rule).
- If the owner later edits the same detail on Google, the guard records it like any outside change; nothing of
  ours overwrites it.
- Risk: a wrong entry reaches the public listing. Mitigations: validation, the readable "current vs new" screen,
  and the approval step.
- **Hours the editor cannot hold stay on Google.** The editor has one opening and closing time per day. When
  Google's hours have a split shift (a lunch break) or a period past midnight, sending the editor's version would
  delete periods, so the page shows those hours read-only with "Change hours on Google", and the server refuses the
  proposal too (`canEditHoursInApp`, checked against the fresh Google read).
- Scans stored before this change still carry the old fix text ("on Google") next to the new "Change it here"
  button until the next daily scan; the fix kind and link are corrected at once.
