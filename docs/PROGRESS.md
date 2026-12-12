
## 2026-12-12: visual refresh

- Theme: bright blue and white (light, default), black and blue (dark). The header button swaps between the two; "System" stays under Account.
- Home page restyled, taking cues from 8x.social: tall condensed headlines (Archivo), gradient hero with example notifications, a moving strip of sample review posters (`section-showcase.tsx`), bento feature cards, stacking steps, gradient closing panel.
- Signed-in screens: gradient primary buttons and softer lifted cards (`[data-app]` rules in `globals.css`).
- Not checked: pricing, sign-in and most signed-in screens beyond the dashboard.
- App skin for phones (same day): blue gradient business card, navy dark mode, floating bottom bar, rounder cards. Fixed a missing `data-app` marker on the main shell, without which the signed-in styles never applied. Looks only.
- Sign-in, pricing, the lower home sections and the footer restyled to match (same day).

- Website builder with four templates (`docs/modules/sites.md`); the two one-time pricing plans removed. Migration `20261212040000_mini_site`.
