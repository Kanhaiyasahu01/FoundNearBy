# 0026. Services are pushed add-only, as one action per sync

Status: Accepted (design agreed 2026-11-19)
Date: 2026-11-19

## Context

Services live in FoundNearBy's own profile (the `Service` table), so, unlike categories
([ADR 0025](./0025-categories-owner-started-no-canonical-copy.md)), detection may propose
pushing them to Google ([ADR 0002](./0002-canonical-profile-source-of-truth.md)). But Google's
rules make a naive sync dangerous:

- `locations.patch` with `updateMask=serviceItems` takes the **whole list**. Per-item update is not
  supported ([Add Services](https://developers.google.com/my-business/content/services?hl=en)).
- A listing can hold items FoundNearBy does not model: Google-predefined (structured) services,
  prices, language-tagged labels, anything Google adds later. Rebuilding the list from FoundNearBy's
  narrower model would silently drop them.
- An item that exists only on Google may be one the owner added there. Removing it automatically
  is the automatic undo Google's policy forbids.
- Not every listing may edit services (`metadata.canModifyServiceList`).
- Both real businesses have `GBP_PROFILE_UPDATE` set to auto-approve, and every business has
  services (onboarding requires them), so an auto-approved sync would publish services unseen.

## Decision

1. **Add-only.** Detection proposes only the owner's services that are not on Google. It never
   proposes removing anything. Removal, when built, is something the owner starts.
2. **One action per sync**, whose value is the set of services to add. Because every write
   replaces the whole list, two per-service actions would race or overwrite each other. The owner
   meets "per-service approval" by **unticking** services on the approval screen: the approved
   value is a subset of the proposal, checked on the server (a name that was never proposed is
   ignored).
3. **Write by read-modify-write inside the wire client.** It reads the list raw, keeps every
   existing item exactly as Google returned it, appends the new free-form items under the main
   category read fresh, skips names already on the listing or predefined for the category (ignoring
   case), and sends nothing if nothing is new. The read happens right before the write, so no
   separate stale check is needed (unlike categories, where the owner's value replaces a set).
4. **Never auto-approved**, whatever the automation policy says (same guard as categories). A
   separate policy setting can be added later if owners ask for it.
5. **Eligibility and prerequisites are checked twice**: detection proposes nothing when Google says
   the listing cannot edit services or it has no main category, and the apply step refuses with a
   reason if that changed.
6. Read-back (verification) passes when every approved name is on the listing or predefined there.

## Consequences

- Safe by construction: an unticked or missing service can never be added, and nothing on Google is
  ever removed or altered by a services sync.
- A service renamed in FoundNearBy adds the new name and leaves the old one on Google until the
  owner removes it there (removal is a later, owner-started feature).
- Matching a FoundNearBy service to a Google predefined service (as a structured item, which Google
  prefers) is left for later; for now a predefined name is simply not duplicated.
- The free-form field name (`category` per the reference, `categoryId` per the guide's example) is
  confirmed only by a real write; see the roadmap.
