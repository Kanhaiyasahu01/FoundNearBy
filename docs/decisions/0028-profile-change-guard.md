# 0028. Profile change guard: snapshots and change records, never an automatic revert

Status: Accepted (design agreed 2026-11-19)
Date: 2026-11-19

## Context

A Google listing can change without FoundNearBy: the owner or a manager edits it in Google
Business Profile Manager, a customer's suggested edit is accepted, or Google itself updates a
field. Competitors sell this as monitoring (Falcon Guard, Fly Agent, OpenGMB). Today FoundNearBy
only compares the fields it edits (description, website, phone, hours) against the owner's
profile, once a day and after a save, and has no memory of what changed or when.

Constraints:

- Google's policy does not allow automatic reverting of listing changes, and Google never says
  who made an edit.
- Google reformats values on its own (a phone returned as `+91 98765 43210` for
  `098765 43210`), so a plain text diff would raise false alerts all day.
- Detection already owns "make Google match the owner's profile" for description, website, phone
  and hours. A second restore action for the same field would compete with it.

## Decision

1. **Hook into the existing check.** `gbp.detect` already reads the listing (daily, and after a
   save). `recordListingChanges` reuses that read, so the guard adds no Google call. A failure
   (including a database that has not been migrated yet) is logged and skipped, and never breaks
   the profile sync.
2. **Two small tables** (`ListingSnapshot`, `ListingChange`; migration `add_listing_guard`).
   The snapshot is the last-seen listing in comparable form: name, address, phone, website,
   description, hours, categories and services. A change row is one field that differs from the
   previous snapshot.
3. **Compare by key, not by text.** Keys use the same rules as detection's read-back check
   (phone as E.164, website by host and path, collapsed text, category ids as a set, service
   names ignoring case), so reformatting is never a change.
4. **A baseline is silent, and tied to the listing.** The first look only stores the snapshot.
   A different `externalId` (for example moving from test data to real Google) resets the baseline
   instead of flagging every field.
5. **Honest attribution.** A change is `FOUNDNEARBY` only when one of our own sent actions for that
   field (`SUBMITTED` or `VERIFIED` since the last snapshot) explains the value Google shows now.
   Everything else is `OUTSIDE`: the owner on Google, a manager, an accepted customer suggestion
   or Google. Name and address are never written by FoundNearBy, so they are always `OUTSIDE`.
6. **Atomic and idempotent.** The snapshot swap checks its version, and each change has a key
   from business, field, previous version and old/new value hashes, so two overlapping runs
   record a change once.
7. **Never revert by itself.** The guard writes only its own two tables. It creates no action.
   Any restore is an awaiting-approval action the owner approves ([ADR 0027](./0027-critical-changes-always-ask.md)).
   For the fields detection owns, the alert links to detection's existing proposal rather than
   creating a second action. Name and address can only alert.
8. **Bounded history.** Changes older than 180 days are dropped on the next run.
9. **Watch or ignore per field (slice 3a).** `Business.guardIgnoredFields` (migration
   `add_guard_ignored_fields`) lists the fields the owner stopped caring about; empty means all are
   watched, so a field added later is watched automatically. Ignoring only stops ALERTING: the change
   is still recorded, already marked seen, so the history stays complete and the Home count needs no
   change; the snapshot moves on either way, so watching again later shows nothing stale; and
   ignoring marks that field's open changes as seen. It does not touch detection: FoundNearBy still
   proposes to keep description, website, phone and hours in sync with the owner's profile. Because
   "Keep this change" works only on open changes, ignoring a field also removes it for that field's
   pending changes; the Business-page sync proposal is unaffected.

10. **Putting a change back (slice 3b).** Each change now stores its old and new value for the two
    fields that can be put back (`ListingChange.beforeData` / `afterData`; migration
    `add_listing_change_data`; the snapshot's new `data` is optional so an old snapshot still parses
    and the baseline is kept). Changes recorded before this have no values and offer no restore.
    - **Categories** become an awaiting-approval action that undoes only THAT change against what
      Google shows now: re-add what it removed (if still missing) and take off what it added (if
      still there). Later edits on Google are kept, the main category always comes from Google now,
      and a change to the main category is refused (it needs its own confirmation, ADR 0025). It
      never goes out without the owner's approval (ADR 0027) and, like any categories proposal,
      replaces a categories change already waiting (one proposal per business and field).
    - **Services** are not restored by an action of their own: detection owns them and would close
      such an action on its next run, and ADR 0026 is add-only. "Add back to my profile" copies the
      removed names into the owner's profile (profile-form limits, duplicates skipped in any case);
      detection then proposes adding them to Google, which the owner approves. FoundNearBy still
      cannot remove a service that was added on Google.

## Consequences

- A change made on Google is noticed within a day (the existing check cadence), not within hours.
  Faster polling belongs with the cadence work (roadmap F16).
- A migration is needed before the guard works on a database: `prisma migrate deploy`. Until
  then the guard logs and skips; nothing else breaks.
- A services change attributed to FoundNearBy is judged by "our sent action explains the value",
  so an owner adding a different service in the same window could be misread as ours. Rare, and
  the cost is a missing alert, not a wrong write.
- Alerts, history and restore are built on top of these records in later slices.
