# Onboarding and the canonical profile

> **2026-11-26, deep links and AI on the Business page:** every in-app fix opens the exact section, not the top of the
> page. Sections have anchors (`#from-google`, `#contact-on-google`, `#business-details`, `#business-services`,
> `#google-categories`, `#google-attributes`, `#google-links`); the Google cards stream in later, so their anchors sit
> on wrappers in the first HTML, and a small client leaf (`ScrollToHash`) waits for a section to appear and scrolls to it.
> The fix links (`FIX_ACTIONS`), profile health and suggestions use them. The opening-hours editor has a "Write with AI"
> box (type the hours in words, the grid fills in to check), and the From Google card has "Write a better description
> with AI". See [llm-and-agents](./llm-and-agents.md#ai-in-more-places-2026-11-26).

> **2026-11-26, [ADR 0042](../decisions/0042-in-app-editing-of-phone-website-hours.md):** phone, website and
> opening hours of a connected listing are editable in the app again. `/business` has a "Phone, website and
> opening hours" card (`ContactOnGoogleCard`): each detail shows what Google has and a "Change" form. Saving
> (`proposeProfileFieldAction` -> `proposeProfileField`) validates the entry, reads the listing FRESH, refuses a
> value Google already shows, and creates ONE awaiting-approval `GBP_PROFILE_UPDATE` action; the owner lands on
> `/actions/<id>` and "Send to Google" is the single approval, followed by the usual 10-minute read-back. The
> entry is NOT saved to the working copy first (the daily sync would overwrite it), and `gbp.detect` no longer
> counts phone, website or hours as "checked" so it cannot close the owner's proposal. Name and address stay on
> Google. The score tasks for these (`edit_contact`) open the card; the stored-scan fix kind is corrected at
> model-build time for scans stored before this change. Code: `src/server/actions/profile-field-{build,proposal,actions}.ts`.

> **2026-11-19, [ADR 0031](../decisions/0031-google-is-the-source-of-truth.md):** for a listing
> connected to Google, Google leads. The working copy below is refreshed from Google by the daily
> check, and `/business` shows name, description, address, phone, website and hours read-only
> ("From Google", with "Edit on Google" and "Refresh from Google"). The owner edits only what
> FoundNearBy owns there (category label, type, services, WhatsApp, email), and the server ignores
> a posted Google-owned field (`saveProfileAction` -> `connectedProfileSchema`,
> `saveOwnerProfileFields`). The manual wizard and the full profile form below still apply to a
> business that is not connected to Google.
>
> **The Google-first start (Day 1c).** "Continue with Google" on `/login` signs the owner in and
> lands on `/api/gbp/start`: a brand-new owner goes straight into the Business Profile consent
> (still a second Google screen; sign-in stays profile-only so Google's unverified-app warning is
> not shown on every sign-in and tokens stay encrypted in `GbpConnection`), a returning owner goes
> to `/dashboard`. `/connect-google` then shows the owner's listings; choosing one imports it in one
> click (`importGoogleProfileAction` with `oneClick`): the working copy is built straight from
> Google by `buildGoogleFirstProfile` with no review form, nothing is cut short, and a listing with
> no phone or no services still passes the entry gate (`isStarterComplete` for a connected
> listing). The first Google check AND the first review check (`gbp.reviews.sync`, the normal one) are queued at
> import (2026-11-26), so the owner sees how many reviews wait for a reply right after connecting, not after the
> scheduler's next tick (which never comes on a machine with no scheduler). The review check is skipped for an
> unverified listing, and a failure to queue it never fails the import. The review form remains behind
> `?review=1` and in add-another-location mode. A failed or cancelled consent returns to
> `/onboarding` with a plain message and the single "Continue with Google" button, never a loop.
>
> **Sign-in rules (`signInDestination`).** At sign-in only: an owner whose business is not connected
> to Google (brand new, or created by hand) goes straight to the Google consent; an owner with a
> connected listing goes to the dashboard and a Google check is queued so the verification status
> is fresh. Linking Google to a business the owner already has keeps their WhatsApp, email,
> category label, and their phone and services when Google has none (`mergeWithExistingBusiness`).
> **Verification cue:** the profile card on Home shows a red "Not verified, verify now" chip beside
> "Edit profile" whenever Google reports the listing unverified, until it is verified. An unknown
> status shows nothing (we never claim "not verified" unasked); the status resolves on the first
> Google check.

**Purpose:** capture the business facts once, in FoundNearBy's own record (the
**canonical profile**), as fast as possible on a phone. Everything else (audits,
Google updates, later websites) builds on this record.

**Code:** `src/server/business/`, `src/components/onboarding/`,
`src/components/business/`, `src/components/businesses/`,
`src/components/dashboard/`, routes `/onboarding`, `/connect-google`,
`/business`, `/businesses`, `/dashboard`.

## Multi-business (active location)

An organization may own many `Business` rows. `getWorkspace()` loads up to 50
in one query and picks the **active** business from the HttpOnly cookie
`lp_active_business` when that id belongs to the org; otherwise the oldest
business. Switch / create actions
(`switchBusinessAction`, `createBusinessAction`) re-check membership before
writing the cookie. UI: `/businesses`, header switcher, Account shortcut.
See [ADR 0010](../decisions/0010-nav-and-multi-business.md).

## Two ways in

At first sign-in the owner sees a fork (`start-fork.tsx`): **Import from Google**
(only offered when a GBP provider is configured) or **Enter details**.

### Manual wizard: three short steps

| Step | Asks | Saved by |
| --- | --- | --- |
| `basics` | Business name, city | `saveBasics`: creates the organization, owner membership, a `DRAFT` business and its primary location in **one transaction**, so a half-created tenant cannot exist |
| `offer` | Category, business type, services | `saveOffer` (`applyServices` keeps existing service rows for names that stay) |
| `contact` | Phone or WhatsApp (one required), email, optional links | `saveContact` flips the business to `STARTER_COMPLETE` |

Rules that keep it robust:

- **Progress is derived from saved data** (`firstIncompleteStep`), not stored
  separately. The owner can close the tab anywhere and resume at the right step.
- `?step=` can only go **back** to edit an earlier step (`resolveRequestedStep`);
  the URL can never skip a required question.
- Required facts are all-or-nothing and gate entry. Optional facts only ever add
  to the completeness score; nothing optional can block an owner.
- Phone numbers are normalised to E.164 (`normalizePhone`, India-first: "98765
  43210", "+91-98765-43210", "09876543210"); websites to https (`normalizeWebsite`).
  Unparseable input is rejected, not guessed.
- Categories are an India-first starter list with free text always allowed; service
  suggestions never guess for free-text categories (`categories.ts`).
- A "Help me set up" WhatsApp button appears only when `HELP_WHATSAPP_NUMBER` is
  set, and sends a fixed message with no owner data in the URL.

### Import from Google

```mermaid
sequenceDiagram
  participant O as Owner
  participant A as App (server actions)
  participant P as GbpProvider
  participant DB as Postgres
  O->>A: Import from Google
  A->>P: beginConnect(owner)
  alt backend needs consent
    P-->>O: redirect to consent screen (PKCE)
    O->>A: /api/gbp/oauth/callback
  end
  A->>P: listLocations(owner)
  P-->>O: pick one listing (review screen)
  O->>A: confirm reviewed form
  A->>P: re-check listing is reachable by this owner
  A->>DB: one transaction: Business + Location + Services + ChannelProfile(CONNECTED, IMPORTED)
```

- The **provider decides** what "connect" means (a server-side token is ready
  at once; an owner who already consented goes straight to the picker; otherwise
  a consent redirect). Product code never sees tokens or wire JSON
  ([gbp-channel.md](./gbp-channel.md)).
- The review form is **validated like the profile editor**. Provider data wins
  where it exists, otherwise what the owner already saved is kept
  (`buildImportDraft`), so reconnecting never wipes facts the owner typed.
- The chosen listing is **re-checked against what the provider says this owner
  can manage**; a client-sent id is never proof of access.
- **One listing, one workspace.** Listings already linked to another workspace
  are hidden from the picker (`findLocationsLinkedElsewhere`), and the unique
  `(channel, externalId)` index settles races
  (`GbpListingAlreadyLinkedError`). See [data-model.md](../data-model.md).
- With no provider configured the option is off and manual entry is used.
- **Disconnect Google** (Account page) revokes the grant where the backend
  supports it and always forgets it locally; the listing drops from `CONNECTED`
  to `DISCOVERED` but stays tied to the workspace (`gbp-disconnect.ts`).

## After onboarding

- **/business** edits the full canonical profile, including **opening hours**
  (`Location.regularHours` via the phone hours editor). Saving queues a GBP
  detect so hours can sync through the action spine.
- When the business first reaches `STARTER_COMPLETE`, the `profile.ready` event
  (`emitProfileReady`, runs after the response via `after()`) queues the **first
  free audit**, so the owner sees value in the first session
  ([audit.md](./audit.md)).
- `/dashboard` shows the **completeness meter**: required facts are 60%, optional
  boosters (such as connecting Google) make up the rest. Missing items are ranked
  biggest gain first, each with *why we ask* and a one-tap link
  (`computeCompleteness`).
- `/business` edits the profile (`saveProfileAction`). Saving it with a connected
  Google listing queues a background comparison so the owner may be offered a
  Google update ([action-spine.md](./action-spine.md)).

## Guarding

Every page that needs a finished profile calls `needsOnboarding(workspace)` and
sends the owner to `/onboarding`; `/onboarding` sends a finished owner to
`/dashboard`. The two checks never point at each other, so there is no loop.
The workspace comes from `getWorkspace()` (cached per request, one query, tenant
scoped by `members.some.userId`); ids are never taken from the client.

## Failure modes

| Situation | Behaviour |
| --- | --- |
| Google unreachable during import | Friendly error on the connect screen, owner can retry or enter details |
| Listing belongs to another workspace | Not shown; a racing import gets "already linked to another FoundNearBy account" |
| Owner leaves mid-wizard | Resumes at the first incomplete step |

## Tests

`completeness`, `contact-format`, `progress`, `gbp-import`, `gbp-import-draft`,
`gbp-linking`, `gbp-disconnect`, `gbp-actions` unit tests under
`__tests__/unit/server/business/`; `__tests__/integration/gbp-import-flow.test.ts`
(the whole import against the local replica) and
`__tests__/integration/db/linking-guard.test.ts` (the uniqueness guard on a real
database).

## Test tool: "Disconnect and start over"

Plain **Disconnect Google** (Account) only revokes FoundNearBy's access and drops the link to DISCOVERED; the
business and everything learned from Google stay, so reconnecting RESUMES where it left off (no fresh import,
no first check). For testing and demos there is a second button that makes the next connect a true first
time. Code: `src/server/business/reset-policy.ts` (pure gate), `reset.ts`, `reset-actions.ts`,
`src/components/account/dev-reset-card.tsx` and `dev-reset-section.tsx`.

- **What it does.** Deletes the ACTIVE business (taken from the session, never the form): its location, Google
  link, services, reviews, stored score and baseline, audits, actions and drafts, settings (all tables cascade
  from the business) and its jobs (they name it only inside their payload). Then, when no other business is left
  on the account, it revokes FoundNearBy's Google access (the grant is per account, so it is kept while another
  business still uses it). The login and the account stay; the owner lands on `/onboarding` and runs the real
  first-time flow: pick the listing, fresh read from Google, first audit, first check with the "Running your
  findings" bar.
- **What it never does.** It makes no write or delete on the real Google listing. The only call to Google is the
  token revocation, the same one Disconnect makes. A listing's Google id is free again afterwards.
- **Who may use it.** Everyone signed in while `NODE_ENV` is not `production` (dev, tests, demos); in production
  only the emails in `DEV_RESET_EMAILS`, nobody when unset. The action re-checks this on the server; hiding the
  button is not the protection. A typed word (`RESET`) guards against an accidental tap.
- **Limits.** Only the active business is reset. Photos already uploaded to the image host are not deleted there
  (the rows go; the stale sweep only handles rows it can see).
- **Tests.** Unit: gate and confirmation, action scope (session business, no Google write, revoke only for the
  last business). Database: `__tests__/integration/db/business-reset.test.ts` proves one business and all its
  data go while another on the same account stays, and a business from another account is refused.

## Adding more Google locations (multi-location, ADR 0024)

One Google listing is one `Business`; the organization groups them. `/connect-google?add=1`
(button "Add from Google" on Businesses) lists the account's locations. Ticked ones with a
complete profile become businesses at once (`gbp-bulk-plan.ts` decides, `gbp-bulk-import.ts`
writes, one transaction each); ones with gaps go through "Review first", the normal review
form in add mode (`mode=new`). The server re-reads the owner's Google locations, so a
client-sent id is never proof of access.

Rules that matter:

- Add mode never reads or changes the active business, and builds drafts with no existing
  business so saved facts cannot leak between locations.
- A listing already added here shows "Already added as <name>"; one linked to another
  FoundNearBy account is hidden (unchanged).
- The default relink path refuses to re-point a business already linked to a different real
  Google listing (`assertRelinkAllowed`).
- At most `BUSINESS_LIST_LIMIT` (50) businesses per organization.
- Only the first business of an empty organization queues the first audit.
- Overview: `overview.ts` returns per-business counts in three queries.

Known limits of the overview counts: a review that has a draft reply waiting is counted
both under "to approve" and "reviews to reply"; and "reviews to reply" includes test-backend
(sandbox/local) reviews, so a business moved from the sandbox to real Google keeps showing
its old test reviews until they are cleaned up.

## Categories on Google (Business page card)

`GoogleCategoriesCard` (Suspense leaf on the Business page) reads the live listing and shows the
main and extra categories, a search-as-you-type picker (`CategorySearch`, a client leaf), and Add / Remove
buttons that call `proposeCategoryChangeAction`. That action never writes to Google: it reads
the listing fresh, builds the whole new set with `buildCategoryProposal` (the main category always
comes from Google, never the form) and creates an awaiting-approval `categories` action. Approval
is the generic profile-field path (the value is read-only, like hours). The apply job
(`categoryWriteRefusal`) re-reads Google and refuses to send if the categories changed since the
proposal or the main category differs. Auto-approve skips categories; detection does not list them
among its checked fields. Test backends can show categories but cannot send changes; the hosted
sandbox says it cannot read them. Design: [ADR 0025](../decisions/0025-categories-owner-started-no-canonical-copy.md).

## Ready to send to Google (one tap for the owner's own edits)

After the owner edits their profile, `PendingGoogleChangesCard` (a Suspense leaf at the top of the
Business page) lists the differences waiting to go to Google ([ADR 0027](../decisions/0027-critical-changes-always-ask.md)):
what Google has now, what the owner saved, and a **Send to Google** button. That tap is the owner's
approval, so a manual edit needs one tap, not a review workflow; AI-made proposals use the same list
and the same tap, and nothing is ever sent without it. `listPendingProfileChanges`
(`actions/pending-profile.ts`) is one business-scoped read of waiting profile changes. The button posts to
the normal `approveActionAction` with a `next` path (`safeNextPath` accepts only in-app paths), so it
runs the same approval, apply and read-back path as everywhere else, and **Not now** dismisses (kept as
history, never re-proposed). Services and categories show **Review and send** instead, because they
need ticks or a closer look. Right after a save the card says it is checking Google and refreshes a few
times (`AutoRefresh`, 2 s, at most 8 times), since the comparison runs as a background job. If Google
needs the listing verified first, the card says so instead of offering the button.

## AI-drafted service descriptions

On the services approval screen, **Draft empty descriptions with AI** (shown only when the AI is switched
on) calls `draftServiceDescriptionsAction` (`actions/service-draft-actions.ts`). It never approves or sends
anything. It first checks everything the owner typed (any failure saves nothing), then asks
`draftServiceDescriptions` (`gbp-agent/draft-service-descriptions.ts`, one call, at most 30 names, only the
owner's own facts) about the **empty** rows only. Each draft must pass `checkDraftedDescription`
(`guardrails/drafted-description.ts`): the normal service-description rules plus no price, percentage, award,
certification, ranking, years of experience or guarantee. A draft that fails stays empty and is counted.
In ONE transaction the descriptions are saved on the owner's own services (what detection reads) and the
waiting action's value is replaced, with its idempotency key recomputed from the new value and the unchanged
"current", so the next profile check produces the identical value and finds the same action instead of
replacing it. If the action was already approved or dismissed, nothing changes.

## Services prepared for you (when the profile lists few or none), 2026-11-26

Detection only proposes the owner's OWN missing services, so a business with none of its own got nothing. Now, when
the score's "list at least five services" check fails, FoundNearBy prepares a proposal from **the services Google
lists for the business's category** (`stats.serviceMenu` in the stored scan, so no Google call):
`prepareServicesProposal` (`actions/service-proposal.ts`), run by the weekly profile improvements (third kind, own
switch "Offer the services Google lists", default on; rest periods 30 days after a no, 90 after a yes) and by the
Home button **Prepare for my approval**. Rules, because a service claimed but not provided is a false claim (a
pharmacy "Vaccinations"):
- Names come ONLY from Google's list, never invented. Each carries `source: "google_list"`.
- The AI (`gbp-agent/suggest-services.ts`, counts against the daily limit) may only point at services the owner's own
  profile text states, and must quote the words; `vetServiceAnswers` drops any name outside the list and any quote
  that is not really in the text. The proposal works without the AI too.
- **Only a service with a verified quote starts ticked** (`startsTicked`); every other is unticked, with the intro
  "Tick only the services your business really offers". The quote shows as "From your profile: …". Older proposals
  (the owner's own services, no `source`) still start all ticked.
- One open services proposal at a time (`loadOpenServicesActionId`); the daily check leaves `services` out of what it
  "checked" while one is open, so it is not closed for "everything matches".
- Approval is unchanged (ADR 0026, ADR 0027): add-only, ticked rows by position, nothing is sent until the owner
  approves. **The real services write to Google is still unproven** (the `category` / `categoryId` field name was never
  tried on a real listing), so the owner's first approval is its first real test; a failure shows as FAILED.

## Services on Google (the approval screen)

The owner's services (the `Service` table, edited in the profile) are pushed to Google by
detection ([ADR 0026](../decisions/0026-services-add-only-one-action.md)). `detectServiceSuggestion`
(in `actions/gbp-diff.ts`) proposes the services that are not on Google as **one** `services` action
whose value is the list to add (at most 30 per run; the rest follow the next run). It is add-only:
it never proposes removing a Google service, a name Google predefines for the category counts as
present, and nothing is proposed when Google says the listing cannot edit services or it has no main
category. On the action screen `ServicesChecklist` shows each proposed service with a tick box (all
ticked) and an optional, editable description. `approveActionAction` reads the ticked rows by **position**
(`chooseServices`), so a forged form cannot add anything the proposal did not contain; every description
must pass `checkServiceDescription` (`guardrails/service-description.ts`: 250 characters, no links, emails
or hashtags, plus the category pack's claim rules) and is checked again by the apply step. The approved
description is saved on the owner's own `Service` row (`saveServiceDescriptions`), which is what detection
reads, so the next run proposes the same text rather than a different one. Services are never auto-approved
(`ALWAYS_MANUAL_FIELDS` in `automation/auto-approve.ts`). The apply step re-checks eligibility and the
main category (`serviceWriteRefusal`), then the wire client does the read-modify-write described in
[gbp-channel](./gbp-channel.md#services-slice-1-read-and-a-safe-write). Read-back passes when every
approved name is on the listing.

Search-as-you-type: `CategorySearch` waits 350 ms after the last keystroke (debounce), calls
`searchCategoriesAction`, and ignores any answer that is no longer for the text in the box. It
always says what is happening: a hint under two letters, "Searching…", matches, "No categories
match …", or an error. The server action validates the text, needs a connected listing and a
backend that supports categories, and applies a per-business limit
(`channels/gbp/search-limit.ts`: 30 searches a minute, in memory, best effort) because Google's
quota is per project, shared by every business.
