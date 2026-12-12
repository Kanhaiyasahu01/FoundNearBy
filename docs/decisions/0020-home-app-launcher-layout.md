# 0020. Home as an app launcher (icon grid + insight rail)

Status: Accepted
Date: 2026-11-18

## Context

Home stacked eight sections (scores, Needs you, health, business card,
optimization list, audit link, recent automations, actions card, listing
activity) as full-width rows. On a 390px phone that is several screens of
scrolling before an owner reaches anything they did not already see, and every
tool was reachable only through the Tools tab. Owners use the product one-handed
between customers; the target feel is a native app home (grid of labelled icon
tiles, short sections), not a long article.

## Decision

Home becomes a launcher: a compact hero (identity, strength, three scores), an
optional Needs-you card capped at 3 rows, a quick-access grid built from the
existing Tools catalog (4 icon tiles per row on a phone, 2 cards per row on
wide screens), and a horizontal snap-scroll **insight rail** that becomes a
2/3-column grid on wider screens. Detail moves behind links; Home shows summaries.

## Options considered

- **Keep the list, just trim it.** Least work, but still a long vertical feed
  and does not give one-tap access to tools.
- **Hand-written tile list for Home.** Fast, but a second registry that drifts
  from the Tools dock/sidebar and needs its own capability gating.
- **Tabs / accordion inside Home.** Hides content but needs a client island and
  adds taps for the data owners check most.
- **Chosen: reuse `tools-catalog.ts` + capability flags** (one source of truth;
  gated tools never appear as dead tiles) and use a rail only for secondary cards.

## Consequences

- A new Tools feature appears on Home automatically (one catalog entry).
- Icons now live in `components/app/tool-icons.ts`, shared with the Tools dock.
- `readToolsCapabilities()` (`src/server/tools/capabilities.ts`) is the single
  env-only capability snapshot for nav and Home.
- The Actions count card was removed from Home (two fewer queries); Needs you and
  the Automation tab badge carry that signal. Revisit if owners miss it.
- Side-by-side layouts start at `xl`, not `lg`, because the desktop sidebar leaves
  `lg` content about 770px wide.
- The full profile-health list, optimization list and recent automations are one
  tap deeper than before; if analytics later show owners need them inline, expand
  the matching rail card rather than re-stacking the page.
