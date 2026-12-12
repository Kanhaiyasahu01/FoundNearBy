# 0031. Follow a leading competitor's data model: Google leads, we keep a working copy refreshed from Google

Status: Accepted (product owner, 2026-11-19: "build like a leading competitor; if they make a copy in the
database, we will also make it"). Amends [ADR 0002](./0002-canonical-profile-source-of-truth.md)
for connected listings: the working copy stays, but it is **refreshed from Google** and Google
wins on conflict.
Date: 2026-11-19

## Context

[ADR 0002](./0002-canonical-profile-source-of-truth.md) made FoundNearBy's own copy of the business
(`Business`, `Location`, `Service`) the source of truth and Google a channel that mirrors it. The
product we are building is a leading competitor's model, so the question was whether a leading competitor keeps a copy.

a leading competitor, per its own help pages (vendor-reported): onboarding is "Continue with Google" (no separate
account); **it pulls the business information from Google and keeps its own working copy** plus its
own settings, content calendar, tasks, keywords and baselines; it writes to Google **only when the
owner accepts or approves**; it **never edits the business name, address, phone, website or
hours** (suspension risk) and only suggests categories.

What went wrong in our version: the copy was **never refreshed from Google**. `gbp.detect` (daily
and after a save) does notice an edit made on Google (the change guard, [ADR 0028](./0028-profile-change-guard.md),
diffs the live listing against the last `ListingSnapshot`), but then compared Google with the
stale copy and proposed pushing the old value back ("make Google match your profile"). "Keep this
change" exists only to patch that.

## Decision

1. **Keep the working copy in our database, like a leading competitor.** `Business`, `Location` and `Service`
   stay as the working copy the product reads for dashboards, AI drafting and the optimisation
   score. No table is dropped.
2. **Google leads: the copy is refreshed FROM Google.** Every sync (the first scan, the daily
   check, a manual refresh, and after any write FoundNearBy makes) overwrites the copy's Google-owned
   facts with what Google shows now. An owner edit made directly on Google therefore flows into the
   copy and is never "reverted" by us. On conflict, Google wins.
3. **No more "make Google match your profile".** Detection stops proposing to push the copy back
   to Google. Proposals come from optimisation: AI looks at what Google shows and suggests an
   improvement (a better description, service descriptions, attributes, a photo or post), which the
   owner approves before anything is written.
4. **Follow a leading competitor's safety line.** The default path never writes name, address, phone, website or
   hours; those are shown from Google and the owner edits them on Google. Categories are
   suggestions the owner saves. The existing "Ready to send to Google" card and the profile form's
   phone, website and hours fields leave the default path.
5. **The guard keeps its snapshot.** Google keeps no change history, so noticing an edit still
   needs the previous state ([ADR 0028](./0028-profile-change-guard.md)). With the copy refreshed
   from Google, a change is recorded once and the copy is updated in the same sync.
6. **Approval rules are unchanged** ([ADR 0027](./0027-critical-changes-always-ask.md)): anything
   FoundNearBy writes to Google waits for the owner; only star-gated review replies can send alone.
7. **A Google listing is required** for the product path (a leading competitor needs one). The free audit, which
   needs no Google access, stays as the sales funnel.

## Options considered

- **Drop the copy and read live every time.** Cleaner in theory, but a leading competitor keeps a copy, dashboards
  and drafting need fast local reads, and Google calls have quota. Rejected by the owner.
- **Keep ADR 0002 unchanged and fix only the stale-proposal bug.** Leaves "push my copy to Google"
  as a core behaviour, which a leading competitor does not have. Rejected.
- **Two-way sync.** One wrong edit can overwrite the public listing. Rejected.

## Consequences

- An edit made on Google appears in the copy on the next sync and is recorded by the guard; there
  is no stale proposal.
- The copy can be up to one sync interval behind Google; screens that must be exact (an approval
  that writes) re-read Google first, as the existing apply checks already do.
- Phone, website and hours are no longer edited in FoundNearBy on the default path.
- Existing businesses created with manual onboarding keep working until their owner connects
  Google, then the first sync replaces their facts with Google's.
- Tables are kept; a later ADR can remove columns that nothing uses, with the owner's explicit yes.
