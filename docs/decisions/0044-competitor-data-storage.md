# 0044. What we keep from competitor results, and for how long

**Status:** Proposed
**Date:** 2026-11-30

## Context

A Maps ranking scan returns, for every point, the businesses that rank (name, address, rating, review count, categories,
place ID). The competitor table and the "who ranks here" drill-down need those fields, and momentum (reviews and photos
gained in 30 days) needs them stored from one scan to the next.

We read DataForSEO's [Terms of Service](https://dataforseo.com/terms-of-service) (updated 12 June 2026) and
[Privacy Policy](https://dataforseo.com/privacy-policy/) on 2026-11-30. What they say, and do not say:

- **Storing returned data in our own database:** not stated. **Showing it to our customers inside a paid product:** not
  stated. **Reselling or redistributing:** no general ban and no licence grant found.
- **The one restriction:** SERP data "shall not be used to compete with or adversely affect the business interests of the
  search engine providers from which such data originates" (7.1), and we indemnify DataForSEO for a breach (7.2).
- DataForSEO keeps our task data for 365 days and then deletes it (Privacy Policy 5.a and 6.c).
- **Not read:** the Data Processing Agreement (a PDF the reader could not open). It may say more.
- Nothing in these pages is legal advice, and silence is not permission.

## Decision (proposed)

1. **Sample (sandbox) data:** store everything, including names and addresses. It is not real business data.
2. **Real data, until this record is accepted:** store only the **place ID and numbers** (rank, rating, review count,
   category). No names or addresses. This is what the code does today (`storeCompetitorIdentity` is off for real data).
3. **After the owner accepts this record, and DataForSEO's support has confirmed in writing that storing and showing these
   fields to the owning customer is allowed:** store names, addresses, ratings and review counts for **display to the
   business that was scanned**, switched on by `LOCAL_INTEL_STORE_COMPETITOR_IDENTITY=true`.
   **Names are kept for the newest two scans of each keyword only** (owner's proposal, 2026-12-01, built): when a scan finishes
   and names are being stored, the names and addresses of every older scan of that keyword are cleared. Their ranks, pins,
   ratings, review counts and place ids stay, so history and before-and-after still work; only the identity goes. The number is
   `NAMES_KEPT_FOR_SCANS` (2). This shortens how long names are held but does not by itself answer whether storing them is
   allowed, so step 3's confirmation is still the gate.
4. **Always:** never export, sell or share the data as a dataset, never show one customer another customer's scan, keep
   scans no longer than the configured retention (at most 365 days, matching DataForSEO's own), and support deleting
   everything for one business (built: `deleteSubjectData`).
5. Our use stays within 7.1: we measure a business's own visibility on Maps for that business; we do not build or offer a
   search engine or a competing results product.

## Options considered

- **A. Ask DataForSEO support first, keep numbers only until they answer (chosen).** Costs one email and a little UI
  honesty (competitor rows show a short ID until names are allowed).
- **B. Store names now and assume it is fine.** Gives the best screen today. Rejected: the terms are silent, we indemnify
  them, and the feature is the product's main selling point, so a later takedown would cost more than a delay.
- **C. Never store, re-fetch names live each time.** Avoids the question but costs money on every page view and cannot do
  momentum. Rejected.

## Consequences

- The competitor table works today but shows "Competitor …a1b2c3" for real scans until step 3. Sample scans show names.
- Momentum needs the numbers only (rating, review count, photos), which step 2 already keeps.
- The owner needs to send DataForSEO support one question (see the module doc) and read the DPA.
- Revisit when the DPA is read or support answers.
