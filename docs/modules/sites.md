# Website builder (templates)

One page per business: pick a template, AI writes the words, the owner checks them and publishes at `/s/<slug>`.

- Code: `src/server/sites/` (model, content, store, actions), `src/components/sites/`, `/tools/site`, `src/app/s/[slug]`.
- Templates: Sky, Warm, Bold, Calm. Changing template keeps the words.
- Name, address, phone, hours and services are read live from the business. AI writes only headline, subheadline, about and service descriptions; invented claims (numbers, "best", awards) are dropped and it cannot add services.
- AI: OpenRouter free router (`SITE_MODEL` to pin one); any failure gives plain words from the facts.
- Reviews: up to three 4-5 star, without names; off by default for health and legal businesses.
- Publishing needs a paid plan when billing is on. Unpublished pages are visible only to the owner.
- Not yet: photos, more pages, custom domains.
