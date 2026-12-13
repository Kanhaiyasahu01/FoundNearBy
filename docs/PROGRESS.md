
## 2026-12-12: visual refresh

- 2026-12-12: AI drafts failed with HTTP 402 (no credit, and no answer length limit). Calls now ask for at most 4,000 tokens and try a free model once on 402; a failed draft gets a card reply by name and rating.
- 2026-12-13: AI asks Google's Gemini API first when `GEMINI_API_KEY` is set, then OpenRouter's free chain (flash-lite first: 3.8 flash took 39 s).
- 2026-12-13: the hero story is four WebP stills with CSS crossfades (no video, no script); it fills the hero behind the headline ("They’re not better than you. Just easier to find."), each scene with its own pop-in caption; source pictures in `assets/` (gitignored), served files made by `scripts/hero-frames.mjs`. Prompt: docs/hero-video-prompt.md.
- 2026-12-13: prices are in rupees (Essentials ₹999, Growth ₹2,499 a month, proposals), the same for Razorpay and Stripe. AI defaults to free Gemma 4 with a chain of free fallbacks, ending in OpenRouter's free router; a slow or unusable answer also moves to the next.
- 2026-12-13: a new 4 or 5 star review (last 14 days) now suggests a poster or video in "To do now", with a switch on Home and Automation. On by default; nothing is posted.
- 2026-12-12: "Enable automation" is now the first task in "To do now" after onboarding. It lists review replies, weekly posts and profile improvements, each with its own switch, plus "Enable all"; it stays until the owner taps Done or Not now (remembered in a cookie). 4-5 star replies send by themselves when on, everything else waits for approval.
- 2026-12-12: the sample owner is Kanhaiya Lal Sahu. Review posters default to the green theme, and an empty video recording is retried in the next format.
- 2026-12-12: new structure in the same green colours: tall condensed headlines, a forest hero showing an AI answer, a poster wall, bento features, stacking steps; split sign-in. Public pages only; the signed-in app keeps its plain layout.
- 2026-12-12: Home shows only the business card and "To do now"; the rest is in three folded rows. The competitor card and demo banner are off Home, the sample business is Sahu Dental Clinic, and only Account says "Demo plan".
- 2026-12-12: the look is now a green design (forest ink and lime, Figtree and Bricolage), which replaces the blue theme and app skin noted below. Features are unchanged.
- Theme: bright blue and white (light, default), black and blue (dark). The header button swaps between the two; "System" stays under Account.
- Home page restyled: tall condensed headlines (Archivo), gradient hero with example notifications, a moving strip of sample review posters (`section-showcase.tsx`), bento feature cards, stacking steps, gradient closing panel.
- Signed-in screens: gradient primary buttons and softer lifted cards (`[data-app]` rules in `globals.css`).
- Not checked: pricing, sign-in and most signed-in screens beyond the dashboard.
- App skin for phones (same day): blue gradient business card, navy dark mode, floating bottom bar, rounder cards. Fixed a missing `data-app` marker on the main shell, without which the signed-in styles never applied. Looks only.
- Sign-in, pricing, the lower home sections and the footer restyled to match (same day).

- Website builder with four templates (`docs/modules/sites.md`); the two one-time pricing plans removed. Migration `20261212040000_mini_site`.
- Competitor analysis on Maps ranking, no extra DataForSEO calls. Local setting switched to the free sandbox to protect the test credit.
- Product review fixes: review replies with fill-in blanks are blocked and stripped from drafts; one score on Home; plan line on Home and plan card without payment keys; shorter Tools page; landing page no longer names AI assistants.
- Home now opens with the business that ranks above you (stars, reviews, one next step), from the stored scan.
- 2026-12-13: public-page copy aligned to one message (every local business; accurate, active, trusted; found and chosen). Unused Next.js starter SVGs removed.
- 2026-12-13: review replies follow the review's language (script and Hinglish checked in code, one retry, held if still wrong) and show the English meaning of the review and draft to the owner.
