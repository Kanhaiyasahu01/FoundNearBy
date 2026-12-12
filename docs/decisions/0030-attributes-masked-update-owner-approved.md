# 0030. Attributes: a masked update that touches only what the owner approved

Status: Proposed (slices 1 to 3 built; the owner has not yet confirmed the approval design in points 3 and 4)
Date: 2026-11-19

## Context

Attributes are the yes/no, choice and link facts on a listing (accessibility, payments,
amenities, "identifies as", menu links). Google's rules shape the design:

- `locations.getAttributes` returns what is set. `attributes.list` returns which attributes a
  listing may have. With `parent=locations/{id}` the answer is for that listing's category, and
  Google refuses `categoryName`, `regionCode`, `languageCode` or `showAll` together with `parent`
  (we hit this on real Google).
- `updateAttributes` takes `attributeMask`. **Only attributes named in the mask change.** An
  attribute in the mask with no entry in the body is **removed**; an entry in the body that is not
  in the mask is ignored. Deprecated attributes are accepted but changes are not saved.
- Value kinds differ: yes/no, one choice, many choices, and links.
- Some attributes ("identifies as") describe the owner, not the business, so they must never be
  guessed.

## Decision

1. **Mask-only writes.** The wire client builds the mask from exactly the attributes the owner
   chose to set or remove (`buildAttributesUpdate`), refuses an empty change, a malformed id, a
   duplicate, an id both set and removed, a value that does not fit its kind, and more than 100
   changes at once. Nothing outside the mask is ever sent, so other attributes cannot be altered.
   A masked multi-choice attribute is replaced as a whole, so its explicit "no" choices
   (`unsetValues`) are read, kept and sent back with the owner's change; otherwise editing one
   card type would turn an earlier "no Visa" into "unknown".
2. **Only attributes the listing's category allows** can be offered or submitted: the choice list
   comes from `attributes.list` with `parent` and nothing else. Deprecated ones are hidden.
3. **Owner-started, owner-approved, never automatic.** Attributes have no canonical copy in
   FoundNearBy (like categories, [ADR 0025](./0025-categories-owner-started-no-canonical-copy.md)),
   so detection never proposes them and never closes them. The owner saves changes on their own
   card, which creates ONE partial `attributes` action; under
   [ADR 0027](./0027-critical-changes-always-ask.md) it always waits for the owner in any
   automation mode, and the approval is a plain confirm tap of exactly what was saved (a posted
   value is ignored, so the approved change cannot differ from the saved one). There is no
   untick screen: the owner already chose each change on the card.
4. **No guessing about the owner; AI suggestions are narrow and fail closed.** "Suggest with AI"
   (like the competitors' attribute suggestions) fills in the owner's card; it saves and sends
   nothing, and the owner still reviews and approves through the normal flow. Rules:
   - "Identifies as", ownership and who-is-welcome attributes are never sent to the AI and a
     suggestion for one is always dropped (`isOwnerOnlyAttribute`; ambiguous means excluded).
   - Only attributes that are allowed, not deprecated, not already set on Google or in a waiting
     change; never a link; never a "No" or a choice that says no or none (missing text is not
     evidence of a no).
   - Each suggestion carries a quote copied word for word from the owner's OWN description or
     service names (at least 4 characters, whole words); no quote in the text, no suggestion. With
     no description and no services the AI is not called.
   - At most 10 per request and 5 requests per business per 10 minutes; one model call per press,
     never at page render.
   - The result travels to the card in the link, so the card re-checks it with the same function
     against the fresh list and the owner's current text: a crafted link fills in nothing.
5. **Later saves build on earlier ones.** There is one recommendation per business and field, and
   Google's write order lets the newest approval win and drops older approved ones, which is right
   for whole-field values but would silently drop an earlier attribute change. So each new
   proposal is built on top of any change still on its way (awaiting, approved or sending): the
   newest action always carries every change. A change that nets out to what Google already
   shows is dropped. Because the earlier change usually lands before the owner approves the
   newer one, the newer action also stores the earlier change's values, and the apply check
   (point 6) accepts either "as Google showed when proposed" or "as the earlier change set it".
6. **Checked again when sending.** The apply step refuses (never retries) when an attribute is no
   longer allowed for the category, is deprecated, or no longer fits its choices, and when an
   attribute the change touches was edited on Google since the owner saw it (including its
   "no" choices): sending would silently undo that edit. Attributes outside the change may have
   been edited freely. Read-back uses `getAttributes` and compares only the touched attributes.
7. **Honest capability.** `attributes` is supported on real Google only. The local backend and the
   hosted sandbox answer `unsupported` instead of faking data or success, so the app never shows
   invented attributes. Tests run the real client unchanged against a test-only offline copy of
   Google's API that enforces the rules above (`__tests__/helpers/google-api-fake/`, never
   imported by the app).
8. **Mask format is unconfirmed.** The mask uses the full names Google returns (`attributes/x`).
   Only a real write confirms Google accepts that form; that waits for the owner's go-ahead and
   exact content.

## Options considered

- **Send the full attribute list (replace everything).** Simple, but would silently drop values
  we did not read or model, and is the opposite of Google's mask design. Rejected.
- **Auto-apply AI-suggested attributes.** Customers see them and some describe the owner.
  Rejected by ADR 0027.
- **Per-attribute actions.** Many small actions to approve, and the "newest approval wins" rule
  would drop all but one. Rejected; one partial action per save.
- **An untick screen as for services** ([ADR 0026](./0026-services-add-only-one-action.md)).
  Services are proposed by detection, so the owner needs to prune them; attributes are chosen by
  the owner on the card, so a second pruning step adds a tap and no safety. Dropped.
- **Refuse a new save while one is waiting.** Safe but annoying on a phone. Rejected in favour of
  building on top of the waiting change.

## Consequences

- Safe by construction: an attribute not in the saved change, or not allowed for the category,
  can never change.
- Removing an attribute is an owner-started change in the same action.
- Slice 2 (this action, its apply and read-back, the plain approval screen) and slice 3 (the
  Business-page card that creates it) are built. The card starts from Google's values with any
  waiting change laid over them, so putting a value back undoes a waiting change; it is read-only
  on the local backend. AI suggestions (point 4) are built; they are not click-testable on localhost
  because the local backend cannot write profiles.
- The real-Google mask format stays a known unknown until a real write is approved.
