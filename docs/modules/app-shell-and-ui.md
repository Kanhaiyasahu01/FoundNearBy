# App shell and UI

**Purpose:** a phone-first, app-like product. Owners are on 4G, one-handed,
between customers. Rules: `.cursor/rules/mobile-first-app-ux.mdc`,
`web-vitals-and-frontend.mdc`, `nextjs-react-patterns.mdc`.

**Code:** `src/app/`, `src/components/`.

## Routes and shells

| Group | Shell | Routes |
| --- | --- | --- |
| `/` , `/login` | Marketing / sign-in | public; no shell |
| `(app)` | Persistent shell: top bar plus bottom tab bar under `md`, collapsible sidebar from `md` | `/dashboard`, `/automation`, `/reviews`, `/business`, `/businesses`, `/businesses/new`, `/posts` / `/media` (when GBP capabilities supported), `/audit`, `/audit/[auditId]`, `/actions`, `/actions/[actionId]`, `/tools`, `/account`, `/account/templates`, `/admin`, `/admin/jobs` (ADMIN only) |
| `(focused)` | Focused flow: no tabs, no sidebar, back plus progress | `/onboarding`, `/connect-google` |
| `/api` | Route handlers | `auth/[...nextauth]`, `gbp/oauth/callback`, `jobs/run` |

The shell lives in `(app)/layout.tsx`, so switching tabs never remounts the
chrome. Pages must not wrap the shell again.

The mobile FN mark is 40×40px, matching the profile icon, in both the ready
header and its loading fallback. Its link keeps a 44×44px tap target.

On phones, the signed-in top bar uses the same forest-and-lime **FN** text mark
as the desktop sidebar, with a 44px home-link target and accessible name
“FoundNearBy home”. The loading shell keeps the same mark. Public and focused
flow headers retain their existing branding.

Tabs are data in `src/components/app/nav-items.ts`: owners see **Home,
Automation, Tools, Reviews, Account** (5, Tools in the centre;
[ADR 0035](../decisions/0035-reviews-tab-returns.md), which supersedes the tab set of
[ADR 0034](../decisions/0034-four-tabs-tools-hub.md)). The Tools tab lights for `/tools/*` and
`/audit/*`; Reviews lights for `/reviews`.

**Top bar Activity bell** (`RecentActionsHeader`): links to **`/activity`**
(not a popup). Badge = actions newer than the last visit (`lp_activity_seen_at`
cookie, stamped when `/activity` mounts). Opening the page clears the count
until newer work appears. Data: `src/server/dashboard/recent-actions.ts`.

**Home** launches FoundNearBy product features (`tools-catalog.ts` →
`/tools/actions`, posts, reports, business, …). **Visibility audit** is not on
Home’s Grow grid — it lives on the Tools shelf.

**Tools** is a utility shelf (ADR 0021): the Tools tab is a plain route to the
`/tools` hub (`tools-hub-view.tsx`) — same pattern as Home, no popup tray and no
nested sidebar children. Catalog: `utility-tools-catalog.ts` (Check / Ideas).
Live today: Visibility audit → `/tools/audit`. Everything else is honest
**Soon** (visible, not clickable). The Tools tab lights only for `/tools`,
`/tools/audit`, and future `/tools/u/*` — opening `/tools/actions` from Home
does **not** light Tools.

Path aliases (`/actions`, `/posts`, `/media`, `/audit`, `/business`,
`/businesses`, `/account/templates`, `/tools/connect` → `/connect-google`) are
`redirects()` in `next.config.ts` (query kept) — never redirect-only
`page.tsx` files, which break Cache Components' `instant` prerender check.
`/automation` stays a real page. Layout `(app)/tools/layout.tsx` is the outlet
shell for both the hub and feature pages. Badges: Agent activity on
**Automation**; review replies waiting on **Reviews**; every other approval on **Tools** (`9+` cap).

**Tools hub** (`tools-hub-view.tsx`): growth tools first as cards with their waiting
counts (Reviews, then the Premium **Maps ranking** card when it is set up, Posts, Photos, Ask for reviews, Calendar, Enquiries), then Agent work,
Analytics and Your workspace as tiles, then the checks shelf. Catalog: `tools-catalog.ts`.

## Home (`/dashboard`): app-launcher layout

Home is a compact launcher, not a long feed (ADR 0020). Top to bottom, all
server components composed by `dashboard-view.tsx`:

| Block | Component | Notes |
| --- | --- | --- |
| Greeting | inline in `dashboard-view.tsx` | role caption, `Hi, {firstName}`, phone-only business hint |
| Hero | `home-hero.tsx` | dark banner: business, Edit profile, verify chip, the Local Visibility Score ring and line, then four small scores (this week, customer actions, automation, reviews): 2 x 2 on a phone, four across from `sm` ([optimization-score](./optimization-score.md)) |
| Needs you | `attention-feed.tsx` | only when something is waiting; top 3 rows, "All actions" link; 3-up grid from `xl` |
| This week | `week-card.tsx` | the weekly plan (four habits, progress, weeks in a row), then the other fixes, then "See all N fixes" ([ADR 0036](../decisions/0036-weekly-plan.md)) |
| How customers found you | `home-numbers.tsx` | calls, directions, website clicks vs the previous 28 days, views as a small line; own Suspense |
| Insights | `insight-card.tsx` (`InsightRail`, `InsightCard`) + `insight-cards.tsx`, `profile-health-card.tsx` | Recent agent activity, Profile health, Free audit. Phone: horizontal snap-scroll rail. `md`: 2-column grid, `xl`: 3 |

There is no tool launcher on Home any more (ADR 0034): every tool is under Tools.

### Home in four parts (2026-11-26 cleanup, owner: "owners must not lose any information or action")

Home had about 13 stacked blocks. It is now the greeting and hero, then four labelled parts. **Nothing was
removed; every block moved.** The inventory below is the check that no owner action or piece of information was lost.

| Old block | Now | Shown when |
| --- | --- | --- |
| Verify banner (red) | top, unchanged | the profile is not verified |
| Hero (score and four tiles) | top, unchanged | always |
| "Checking your profile" bar | top, unchanged | the first check is running |
| First-run choice | top, unchanged | before the owner chose, or right after |
| Ready for your OK | **To do now**, first | something is prepared (verify lock text unchanged) |
| Needs you (failed, verify, changed on Google, enquiries, weekly review ask) | **To do now**, second; now shows up to 6 rows (was 3) so none hides behind another | something waits |
| *(new)* photo request | **To do now**, inside Needs you: one row, a waiting post that asked for a photo first, else the "too few photos" task (which then leaves This week) | a photo is wanted and the profile is verified |
| *(new)* "N things need you" / "You are all caught up" | **To do now**, heading | always; N = prepared items + Needs you rows |
| This week (habits, other fixes) | **This week** | always |
| Services Google lists | **This week**, under the habits | the stored scan found some |
| "Since your first check" | **How you are doing**, first | something really changed |
| How customers found you | **How you are doing** | always (own Suspense) |
| Your reviews | **How you are doing** | always (own Suspense) |
| Where you rank on Google Maps (Premium, `maps-ranking-card.tsx`) | **How you are doing**, first block | only when Local Intelligence has a data provider; own Suspense; a link to `/tools/maps` ([local-intel](./local-intel.md)) |
| Recent activity, Profile health, Free audit | **Activity and checks**, a folded section (one tap to show) | always |

Known gap: `DashboardSkeleton` (the loading placeholder) still shows the old block order and does not have the four
section headings; it is a short grey placeholder, so only a brief shift on load.

What decided the shape: the competitors' phone apps (Localo, OneLocal, Birdeye, Google's own Business Home) lead with
what to do now and keep reports behind a tap; the evidence was thin (public help pages, no hands-on test), so this is
a reasoned cleanup to be judged by owners, not a copy. The counts come from `needs-count.ts` and `photo-request.ts`
(pure, tested).

Shared pieces: `tool-icons.ts` (`FEATURE_ICONS`, `UTILITY_ICONS`) and
`src/server/tools/capabilities.ts` (`readToolsCapabilities`, env-only) feed the Tools hub.
Breakpoints use `xl` for side-by-side blocks because the sidebar takes about 256px from
`md` upwards.

Loading: the page Suspense fallback is `DashboardSkeleton` (same block order
and rough heights as Home — greeting, hero with its four tiles, Today, numbers,
insight stubs) so the shell does not jump from a short generic skeleton. **How
customers found you** streams in its own Suspense with `HomeNumbersSkeleton` / a
same-size card with calm copy when insights are unavailable. Shell + rail use `min-w-0` /
`overflow-x-clip` so the phone snap rail cannot widen the page.

DB round-trips: shared cached session + workspace, then one parallel batch of
six reads (latest audit, scores, recent automations, suggestions, attention
feed, health); Listing activity adds its own GBP Performance read inside its
Suspense leaf. Chronological Activity lives on `/activity` (top-bar bell), not
on Home — Needs you stays the urgent inbox.

Tests: `__tests__/unit/components/dashboard/home-quick-access.test.tsx`.

## Signed-in desktop workspace

The `(app)` shell releases its outer `max-w-6xl` and direct page-frame width
limits at 768px, including pages under the marked Tools outlet. Desktop uses
the available width with consistent 32px gutters. Inner form, prose, dialog and
preview limits remain in place. The streaming shell fallback uses the same
workspace width to avoid a narrow-to-wide jump.

`src/components/app/desktop-workspace.css` is imported by `AppShell`. All its
selectors carry the `fnb-desktop-` prefix and all rules are inside media queries:
768px for workspace width/header treatment; 1024px for Account's settings grid,
Automation's two columns (the long review-rules editor beside the shorter cards),
and Reviews' work list with a sticky action panel; 1280px for Home's business/score
and metric columns. Expanded Home folds also use two columns at 1280px.
Desktop navigation has spaced rows, a Workspace label and a filled active state;
icon collapse, tooltips and the persisted sidebar preference are retained.

Below 768px the existing phone sizing, stacked content, ordering, safe areas and
bottom tabs are retained. Marketing, login and focused onboarding/connect flows
have no matching desktop workspace classes and keep their existing layout.
No auth, data-loading, provider or mutation behavior changes.

Validation: Chrome screenshots at 390, 768 and 1280px on Reviews; signed-in Home,
Automation and Account inspected on desktop. Run `npm run lint`,
`npm run typecheck` and `npm test`. Database integration suites remain dependent
on a configured test database.

## Appearance (light / dark / system)

Class-based theming via `next-themes` (`ThemeProvider` under the server root
layout). Default is **system**. Tokens live in `src/app/globals.css`:

- `--brand` / `--brand-soft` never flip (hero banners, primary CTAs, avatars).
- `--paper` / `--ink` / `--card` / sidebar tokens invert in `.dark` to a
  near-black shell (`#090a09`, slight green) with elevated cards.
- Surfaces use `bg-card` (not `bg-white`); intentional dark fills use
  `bg-brand` (not `bg-ink`).

Controls: compact cycle button in the app / marketing / focused headers;
segmented System / Light / Dark on Account. ADR:
[0022](../decisions/0022-class-based-dark-mode.md). Tests:
`__tests__/unit/components/theme/theme-toggle.test.tsx`.

## Rendering rules (Next 16 with Cache Components)

- `page.tsx` and `layout.tsx` are **Server Components only**; never `"use client"`.
- Client code lives only in the deepest leaves that need hooks or events.
  `nav-links.tsx` (active tab), `app-chrome.tsx` (sidebar state), and
  `theme-toggle.tsx` are examples.
- Anything that reads the request (session, cookies) sits inside a `<Suspense>`
  with a same-shape skeleton, so the shell paints at once and only the data leaf
  waits. Role-dependent nav items are their own Suspense leaf.
- `(app)/loading.tsx` plus page-level Suspense handle content loading. A full-page
  skeleton on tab change is a bug.
- `usePathname()` suspends on routes with dynamic params that are not
  pre-rendered, so `nav-links.tsx` wraps it in a small Suspense whose fallback
  renders the same list with no active tab.
- Sidebar open/closed persists in the shadcn `sidebar_state` cookie, read on the
  server for `defaultOpen`.
- **Unexpected errors:** `src/app/error.tsx`, `(app)/error.tsx`,
  `(focused)/error.tsx`, and `global-error.tsx` show Try again / Go home.
  Leaf Suspense tiles that must not blank Home use
  `InsightSegmentBoundary` (`catchError`). **Expected** channel soft-fails
  return values and `logExpectedFailure` — see
  [ADR 0023](../decisions/0023-error-boundaries-and-soft-fails.md).

## Mobile checklist for every UI change

390px first, then 768 and 1280. No horizontal overflow, tap targets at least
44px, inputs at 16px, primary action in the thumb zone, content padded above the
tab bar (`calc(5rem + env(safe-area-inset-bottom))`), safe areas respected.
Screenshot the phone width before calling UI done.

## Components map

| Folder | Holds |
| --- | --- |
| `components/ui/` | shadcn primitives (do not edit casually) |
| `components/app/` | shell, nav, page intro, info card |
| `components/theme/` | ThemeProvider + ThemeToggle (client leaves) |
| `components/errors/` | Route error fallback + leaf `catchError` boundaries |
| `components/onboarding/`, `business/`, `businesses/`, `dashboard/`, `automation/`, `reviews/`, `audit/`, `actions/`, `account/`, `admin/`, `tools/` | feature UI, server by default |
| `components/forms/` | shared form leaves (pending buttons, fields) |
| `components/marketing/`, `layout/` | public landing page and site chrome |

Props are narrow serializable snapshots (`BusinessSnapshot`, `ActionView`,
`AuditSnapshot`), never Prisma models. Forms are server-owned: a server action
plus a tiny client leaf for the pending state.

## Why the sidebar must not change markup with the viewport

The sidebar is streamed in its own `<Suspense>` boundary (it waits for the
session). `SidebarProvider` shares an `isMobile` flag (`useIsMobile`, a
`useSyncExternalStore` with a server snapshot of `false`). On a phone-width
window the flag flips to `true` right after the shell hydrates. If the sidebar
boundary hydrates *after* that, shadcn's `Sidebar` renders its mobile `Sheet`
(no desktop `<div>`) while the server HTML contains the desktop markup, which is
the hydration error. The timing depends on how fast the session resolves, which is
why it was intermittent and only seen below 768px.

Fix: `Sidebar` has a FoundNearBy-added `mobileSheet` prop and the app passes
`mobileSheet={false}` (`nav-links.tsx`). Phones keep the desktop markup, hidden
below `md` by CSS, and use the bottom tab bar, so the Sheet was never reachable
anyway. Rule: **markup inside a late-streaming boundary must not depend on a
client-only value** such as viewport width. Regression test:
`__tests__/unit/components/ui/sidebar.test.tsx`.

## Known issues

- The "Hydration failed ... `AppShellReady` ... `Suspense fallback={<div>}`" error
  that appeared on narrow screens is **fixed in code, but not yet confirmed in a
  signed-in browser** (see the next section). If it recurs after a hard reload,
  report it with the width and route.
- The default Next.js 404 text is low contrast inside the app shell, and an unknown
  action id shows the skeleton briefly before the 404. A branded `not-found.tsx`
  for `(app)` is the fix.
