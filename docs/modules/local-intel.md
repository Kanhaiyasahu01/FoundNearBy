# Local Intelligence (`src/server/local-intel`)

Rank, competitor and AI-visibility features at a leading competitor's level, as one self-contained module behind provider ports.
**Plan:** plan-local-intel. **Decision:** [ADR 0043](../decisions/0043-local-intel-module-and-provider-port.md).
**Rules (always on):** [`.cursor/rules/local-intel-provider-adapter.mdc`](../../.cursor/rules/local-intel-provider-adapter.mdc).

## Status

| Slice | State |
| --- | --- |
| 0 Gates | Partly done: sandbox 14 of 14, live R0 passed, terms read (ADR 0044 Proposed). Open: `latlng` read from Google |
| 1 Pure core and the wall | **Committed** (`6fd213b`) |
| 2a Port, factory, client, Maps rank | **Built, not committed** |
| 3 Spend control, caps, live-test guard | **Built, not committed** (pure decision, caps $2.50 a month per business and $0.50 a day) |
| 4 Tables, scan job, spend reservation | **Built, not committed** (migration `20261130100000_local_intel_foundation`, applied to the dev and test databases) |
| 5 Heat map screen | **Built, not committed:** Tools, Reports, **Maps ranking** (`/tools/maps`) |
| 2b Location registry, profiles; 2c AI answers, search volume | Next |
| 7 to 14 | Not started (competitor table from a single scan is already on the screen) |

The pure core (`core/`) calls nothing outside itself. The adapter reaches the network only through an injected transport,
and no test does. **No real money has been spent by this module.** The live host is switched off for every paid method
until the live-test guard and the spend ledger exist (slice 3).

## Environment variables (server-only; added to `.env.example` by the owner)

| Variable | Meaning |
| --- | --- |
| `LOCAL_INTEL_PROVIDER` | `dataforseo`. Unset or anything else means "not set up" |
| `LOCAL_INTEL_DATAFORSEO_LOGIN` | The API login (not the website password) |
| `LOCAL_INTEL_DATAFORSEO_PASSWORD` | The API password |
| `LOCAL_INTEL_DATAFORSEO_ENV` | `sandbox` (free, sample data) or `live` (real money). No default |
| `LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS` | **Live only.** Comma-separated business ids allowed to make real, paid scans. With this and the budget missing, paid calls on the live host stay off |
| `LOCAL_INTEL_TEST_BUDGET_USD` | **Live only.** Total real spend allowed while testing, for example `0.80` |
| `LOCAL_INTEL_MAP_TILE_URL` | Optional. The map pictures behind the heat map: an https address with `{z}`, `{x}`, `{y}` (a tile provider such as MapTiler or Stadia; their free plans are non-commercial, so production needs a paid plan). `off` forces the plain background. **Unset (testing and production alike): the plain map-style background we draw; no free public map server is used** (OpenStreetMap's policy warns that commercial services may lose access). A key inside the address is public in the page, so restrict it to your domain at the provider |
| `LOCAL_INTEL_MAP_ATTRIBUTION` | Optional. The credit shown on the map. Default "© OpenStreetMap contributors" |
| `LOCAL_INTEL_MAP_ATTRIBUTION_URL` | Optional. Where the credit links to (the provider's own page). Only an https address is accepted; default the OpenStreetMap copyright page |
| `LOCAL_INTEL_BASEMAP_PMTILES_URL` | Optional. The https address of one `.pmtiles` map file (OpenStreetMap data), in our own storage or any host that allows range requests. **No default and no built-in address.** Set: the app draws its own real map once per scan area and stores it ([ADR 0045](../decisions/0045-own-basemap-from-open-data.md)). Unset, plain http, an address with a login in it, or anything that is not a `.pmtiles` file: nothing is drawn and the screens keep the plain canvas. For a trial only: `https://data.source.coop/protomaps/openstreetmap/v4.pmtiles`. Production needs our own copy |
| `LOCAL_INTEL_AUTO_SCAN` | **Production profile.** `on` lets the AI agent start the monthly scans by itself. Default off, because every scan spends money for that business: switch it on only when you have decided who gets it (a per-plan or per-business switch is the next step). Never on while testing |
| `LOCAL_INTEL_TEST_GUARD` | Optional, `on` or `off`. Chooses the **test profile** (strict fences, a tick, limits on screen) or the **production profile** (none of that). Unset: on everywhere except `NODE_ENV=production` |
| `LOCAL_INTEL_MIN_BALANCE_USD` | **Production profile, optional.** A balance floor that is always left untouched. Default `0` |
| `LOCAL_INTEL_TEST_MAX_POINTS` | **Live only, optional.** The most points one real scan may buy. Default `25` (a 5 × 5 grid). The setup form only offers grids that fit |
| `LOCAL_INTEL_TEST_MIN_BALANCE_USD` | **Live only, optional.** Balance that must stay untouched after a scan. Default `0.20` |
| `LOCAL_INTEL_LIVE_PAUSED` | **Live only, optional.** `true` is a kill switch: no real scan is bought, whatever else is set |
| `LOCAL_INTEL_MONTHLY_CAP_USD` | Optional. Monthly cap per business. Default `2.50` (owner approved 2026-11-30) |
| `LOCAL_INTEL_DAILY_CAP_USD` | Optional. Daily cap for the whole platform. Default `0.50` while testing (owner approved) |
| `LOCAL_INTEL_STORE_COMPETITOR_IDENTITY` | Optional, `true` to keep competitor names and addresses for real data. Leave off until ADR 0044 is accepted. Sample data always keeps them. When names are kept, only the newest 2 scans of each keyword keep them; older scans keep their ranks and pins but lose the names and addresses (`NAMES_KEPT_FOR_SCANS`). Names appear only for scans made after it is switched on |

Missing, blank or unrecognised values return null from `getLocalDataProvider`. The harness denied reading `.env.example` in
the build session, so the owner added the four lines by hand; they were not checked by the assistant.

## What exists (slices 1 and 2a)

```text
src/server/local-intel/
  index.ts                  the one public interface (a deliberate barrel)
  factory.ts                getLocalDataProvider(env, deps): the only place that reads LOCAL_INTEL_* and wires a backend
  ports/
    domain.ts               shared vocabulary: DataSource, GeoPoint, GridPoint, AI assistants, MapsResultItem, PointOutcome
    local-data-provider.ts  the LocalDataProvider contract: submitMapsRank, collectMapsRank, accountBalance
    capabilities.ts         supported / unsupported per capability
    errors.ts               NotConfigured, Unsupported, Account (stop the run), Retryable, AmbiguousSubmit, Response, Api
    transport.ts            the injected HTTP transport type
  providers/dataforseo/
    config.ts               env reading, the two hosts, endpoint paths, status-code classes
    envelope.ts             zod schemas: the anti-corruption layer
    client.ts               auth, error mapping, read retries with backoff and jitter; a POST is never retried
    maps.ts                 submit (batches of 100, per-request outcomes) and collect
    reference-client.ts     the free live reads (balance, locations, languages): GET only, allowlist, cost tripwire
    fetch-transport.ts      the real network wiring (the only place besides the factory that touches fetch)
    provider.ts             DataForSeoProvider: one class for live and sandbox
    prices.ts               DataForSEO's numbers (vendor-stated)
  config/
    limits.ts               tracking numbers: a leading competitor defaults, Lite, Heavy, ceilings, floors (rule 38)
    scan-settings.ts        recorded scan facts: zoom 13, depth 20, not-found 21, rank bands, radius presets, momentum window
    prices.ts               price-table TYPE, assistant-to-price map, the unpriced-assumption constant
    methodology.ts          METHODOLOGY_VERSION, stored with computed rows
  core/                     pure code, tested with no network and no database
    geo.ts                  buildGrid, haversine, km/miles conversion and formatting
    score-point.ts          one point's Maps results -> rank + competitors seen; skips results with no place id, counted
    rank-metrics.ts         average rank, top share, found share, run summary, colour band
    competitors.ts          competitor table ordered by how often a business outranks the subject; top N
    snapshots.ts            competitor snapshot diff, profile momentum, fastest growing
    cost.ts                 estimators: grid scan, profile refresh, AI check, search volume, monthly total
    limits.ts               resolveLimits (app -> plan -> subject, clamped) and checkRequest (refuses)
    money.ts                micro-USD helpers
    errors.ts               LocalIntelCoreError
```

Ported code (MIT, OpenGMB, copyright notice kept in each file): grid maths, rank metrics, competitor table, snapshot diff.
What changed in the port: bounds are passed in; longitudes wrap at the date line; pending, failed and unavailable points
are excluded from averages instead of counting as "not found"; the first snapshot is `baseline`, never silently
"continuing"; snapshots from different data sources are never compared; competitors are matched by place id only;
ordering is by how often a business beats the subject (a leading competitor's rule), not by appearances.

## Rules this slice enforces in code

- **The wall.** ESLint (`no-restricted-imports` in `eslint.config.mjs`) blocks `@/app`, `@/components`, `@/auth`, `@/lib`,
  `@/server/**`. `__tests__/unit/server/local-intel/boundary.test.ts` resolves relative imports exactly, keeps vendor names
  inside `providers/` and the factory, keeps host-app nouns out, and keeps the core free of clock, random, env and fetch.
  The allowlist is empty; slice 4 names `@/server/jobs/types` when the jobs need it.
- **Money is never a float.** Prices are integer micro-USD; estimators return integers; `formatMicroUsd` prints them.
- **No guessing a price.** An unpriced assistant (Grok, Llama, Claude) makes an estimate throw. A what-if may pass an
  assumption and the result names the assistants it assumed.
- **Configurable numbers.** No tracking number is a literal in logic; `resolveLimits` merges layers and clamps, `checkRequest`
  refuses an end-user request above a limit.
- **Global.** No country, language or unit default anywhere. Distances are metres, shown in km or miles. Tests run India (km)
  and the US (miles).

## Where it appears in the app (placement, 2026-11-30)

A premium feature should be seen on every visit, not three taps deep. A leading competitor keeps its heat maps in a top-level **Reports**
tab, one map per keyword showing the signup baseline beside the latest scan, with an AI-ranking line under each (their help
article, not re-verified for the current layout). Ours is in four places, with no change to the five tabs
([ADR 0035](../decisions/0035-reviews-tab-returns.md)):

| Where | What |
| --- | --- |
| **Home**, "How you are doing", first block | `MapsRankingCard`: a small heat map, average position and top-3 share, or the one next step (set up, first scan, scanning). Premium mark; "Sample data" when on the sandbox. Absent until a provider is configured |
| **Tools hub**, "Grow your business", second tile | **Maps ranking**, Premium chip, straight after Reviews |
| **Reports** tab strip | "Maps ranking" beside What we did, Weekly update and Monthly report |
| **Tools, Competitor scan** tile | now live, a direct link to the competitors on the same screen (`/tools/maps#competitors`) |

**Open question for the owner:** a dedicated bottom tab. The bar holds five tabs; adding one means moving another (the natural
one is Account, into the top bar), which changes a recorded decision. Not done without the owner's say.

## The heat map, compared with a leading competitor

Built from a leading competitor's own pages and help article (read 2026-12-01; their wording is not re-verified for the current layout):

| a leading competitor | Ours |
| --- | --- |
| Numbered, colour-coded pins on a map; the number is the Google Maps position at that spot | **Same.** A real map (standard tiles drawn behind the pins by plain maths: no map library, no Google Maps billing, no script in the browser), a numbered pin at every point |
| Green = good, red = lower, "not in the top 20" in black | **Same:** 1–3 green, 4–10 amber, 11–20 red, 20+ (not found) black, shown in a legend. **The Average position tile takes the same colour** (`averageRankBand`, same thresholds), with a line saying how far it moved since the last scan (the first scan on the Maps screen), so owners see a month-on-month improvement turn it green |
| Baseline map next to the latest, per keyword | **Same:** "Before and after", side by side on real maps (when the two scans measure the same thing) |
| Open any pin to see the competitors ranking there | **Same:** tap a pin; the answer opens below |
| Top competitors, ordered | **Same, ordered by how often each beats you** (a leading competitor's rule), with a link to each on Google Maps |
| 13 × 13 grid, up to 10 keywords, monthly | **Same limits** (a leading competitor level); the testing version holds real scans to 5 × 5 |
| Radius guidance in miles (dense city about 1 mile, rural up to 9.75) | Same ideas in metres, shown in km or miles |
| An AI Visibility line under each map | **Not built** (slice 10) |
| A shareable link or PDF of the report | **Not built** |
| "Top competitor and market value" box | **Not built** (needs search volume, slice 9) |
| The monthly report: calls, directions and website clicks against last month, two maps before and after, work completed | **Built** in the app (see "The monthly report" below). The AI visibility strip, the shareable link and the PDF are not |

The decision about the map base (plan section 8, F) is made: a real map from standard tiles, not Google's map, which avoids
Google's map terms entirely. Pins are sized to the gap between neighbours so a 13 × 13 grid never overlaps itself. The map
credit is always shown. A tile was fetched for real (HTTP 200) for the Sunrise Medical Store area while building this.

### The map background is a swappable part

The pins are always drawn at their real positions on **one shared view** (`HEAT_MAP_VIEW`: 512 px, zoom at most 15). What sits
behind them is one of three kinds, and a test proves the background's view equals the pins' view for every grid size and radius.
The screen always shows the pins. Decision record: [ADR 0045](../decisions/0045-own-basemap-from-open-data.md).

| Kind | What it is | When it is used |
| --- | --- | --- |
| `tiles` | Standard map pictures the browser fetches from a **paid** provider you name, with its credit and link | Only a valid `LOCAL_INTEL_MAP_TILE_URL`. Wins over everything else |
| `image` | **Our own map**: a picture of the scan's area that we draw ourselves from open OpenStreetMap data, store once, and serve as one plain image. Real roads, parks, water, place names, lake and river names and big road numbers; "© OpenStreetMap" on every map. No map library and no script in the browser | When `LOCAL_INTEL_BASEMAP_PMTILES_URL` is set and the picture for that area has been drawn |
| `plain` | A map-style canvas with no roads: faint map-paper lines, distance rings, compass, scale, the area name, the business named under its pin, and "Schematic view". Free, cannot fail | The default, and the fallback until a picture exists |

Nothing is ever fetched from the free public OpenStreetMap server, in testing or production.

**How our own map is made.** The map data is one `.pmtiles` file (OpenStreetMap data cut by Protomaps). Its address is a setting with
no default. The server reads the 6 to 9 small tiles a view needs with range requests (the file is never downloaded whole), paints an
SVG (`providers/protomaps/paint.ts`, pure), and stores it in `LocalIntelBasemap` under a key made of the look version and the view.
Drawing is a job (`local-intel.basemap`, quick lane, 45 second limit, up to 3 tries), queued after a page is sent when the page was
missing a picture, so the next visit shows it; a new area shows the plain canvas once. Pictures are about 70 KB in a quiet area and up
to about 300 KB (90 KB compressed) in the densest city, kept under a budget by dropping the smallest roads first. They stay in light
colours in dark mode. Served by `/api/local-intel/basemap/[key]` (signed-in owner or agency only, key checked, image-only headers,
cached for a year). Changing the look: bump `PAINT_STYLE_VERSION` and every area is drawn again.

**Try it now (testing only).** Put this in `.env.local` and restart `npm run dev:real` (the worker draws the pictures):

```
LOCAL_INTEL_BASEMAP_PMTILES_URL=https://data.source.coop/protomaps/openstreetmap/v4.pmtiles
```

Open Maps ranking: the first visit shows the plain canvas; reload after a few seconds for the map. This public copy is for trying only
(the provider asks that its data is copied, not hotlinked).

**Production needs our own copy of the map data.** Cut a country or a set of cities with the `pmtiles extract` command (`--bbox`,
`--maxzoom=15`) from a current build, host the file at an https address that allows range requests (our server or object storage), and
set the same variable. The whole planet is about 140 GB; the size of an India and a US cut has **not been measured**, so measure first.
Refresh the file once or twice a year.

Swapping the source of the map data is that one setting. Swapping the whole backend is a new provider behind the `BasemapProvider`
port. The only places that know the vendor are `providers/protomaps/` and `factory.ts`.

### The monthly report

On **Tools, Reports, Monthly report** (`/tools/updates?kind=monthly`) the app now shows a report above the
existing email preview, which is unchanged. It reuses `loadUpdateInput` (so the numbers are exactly the emailed ones) and adds
the maps. The email cannot hold the maps (no positioned images or script), so it keeps its numbers and a link.

| Block | Source | When data is missing |
| --- | --- | --- |
| Header: business, "Monthly report · October 2026" | the reported month (the last complete one, in the business's time zone) | n/a |
| Calls, direction requests, website clicks, each with "+35% vs. September" | Google's performance numbers, this month and the one before | Says Google has not shared them, or that the profile must be verified. Never zeros |
| Where you show up on Google Maps: for each of up to 3 keywords, **the first scan ever made and the latest scan** (a leading competitor's default: "since you started"), side by side, each with its own average position and top 3 placements; the area covered ("about 2 km around your business, 13 × 13 points"); one sentence for the change in position; and four tiles for the latest scan: **Average position** (coloured like the pins, with how far it moved), **Top 3 placements**, **Share of local voice** and **Improvement** | this module's finished scans (`getBaselineRun` and `listFinishedRuns`), compared only when grid, radius, centre, method and data source match | Says set it up, or that no scan has finished; a first scan shows one map, no Improvement tile, and says when the change will appear |
| Work completed: posts, review replies, photos, profile updates | the sent actions of the month (`loadDone`) | One sentence when nothing was sent |

**Improvement and share of local voice (`core/click-share.ts`).** a leading competitor publishes a points table for each position (rank 1 = 30, 2 = 20,
3 = 15, 4 = 10, 5 = 8, 6 = 6, 7 = 4, 8 = 3, 9 = 2, 10 = 2, 11 = 1, then 0.9 down to 0.1 at rank 20) and a worked example (ranks 10, 15, 20
moving to 5, 10, 18 is 2.7 points becoming 10.3), but shows the percentage formula only as a picture. **Improvement** is the change in click
share as a percentage of where the business started, computed from exact totals so a leading competitor's example reproduces to the last digit. **Share of
local voice** is our definition (a leading competitor names it and publishes no formula): the share of the most the grid could earn. A point not found
earns 0; a point with no answer is left out, never counted as zero; a business that started with no click share has no percentage.

**Which scans the maps show.** "Latest" (the default) shows the newest finished scans; the numbers above them are for the last complete
month. A **row of past months** (`report-months.ts`, `ReportMonthPicker`) opens any earlier month back to the first scan, at most twelve:
the Google numbers and the work done are for that month and the maps are the scans as they stood at its end.
The shared loader `loadUpdateInput` takes an optional named month for this; weekly updates ignore it.

**The day the owner picks.** The Maps ranking screen has a card ("When your Maps ranking is checked") with a day from the 1st to the 28th,
saved on the subject (`scanDay`, migration `20261201200000`). Until chosen, the staggered day applies. The first scan of a keyword is made
straight after setup whatever the day; the chosen day governs the scans after it, one a month. Saving the settings, or re-running setup from
Google, never overwrites the chosen day.

**Scans wait for the business to open.** The agent creates the scan on the day, and its first step waits until the business is open, from
the weekly hours stored for its Google profile and its own time zone (`business-hours.ts`). A business with no readable hours is scanned at
once. A scan's give-up clock starts when it starts working, so the wait does not count against it.

Not in the report yet: the AI visibility line (slice 10), a shareable link and a PDF (they need the map drawn on our server), and the other
a leading competitor features are not built.

## Two profiles: testing and production

The module has one setting that decides how strict real spending is. **Nothing real is ever bought without it being set up on
purpose.**

| | **Test profile** (default outside production) | **Production profile** (`NODE_ENV=production`, or `LOCAL_INTEL_TEST_GUARD=off`) |
| --- | --- | --- |
| Who can make a real scan | Only the businesses listed in `LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS` | Any business |
| The owner sees | The amber "Real data: your test limits" card, the cost beside the button, a tick box on every scan | **Nothing about money.** Just "Scan now" |
| Test budget and points-per-scan limit | Required (default 25 points, a 5 × 5 grid) | None: the plan's own grid limit applies |
| Balance | Read free before every scan; refused if unreadable or if it would go below the $0.20 reserve | Read free; a scan is refused only if the account cannot pay; an unreadable balance does not stop it |
| Refusal messages | The exact reason and numbers | A short friendly sentence ("Map scans are not available right now"), never a balance or a cap |
| Platform daily cap default | $0.50 | $25 (a safety net; set `LOCAL_INTEL_DAILY_CAP_USD` to the real number before taking customers) |
| Setup (place ID, map location, language, country, keywords) | A **Set up from Google** button on Tools, Maps ranking, which does what the agent does (a hand-entry form is tucked away for listings Google returns no map location for) | **Nobody types anything.** The AI agent reads the connected Google profile in its daily run and sets it up itself |
| Scans | **Scan now** button (with the tick) | The AI agent starts each keyword's scan once a month, on a day that depends on the business (only when `LOCAL_INTEL_AUTO_SCAN=on`). No button |
| Not connected to Google | Says so | One line and a **Connect Google** button; nothing else |
| Always on in both | Monthly cap per business ($2.50), the pause switch, one scan per keyword at a time, a repeat of the same scan shown instead of re-bought, the scans-per-month allowance | the same |

In production the platform's own limits still protect the money, quietly; the owner never has to know about them.

### `.env.local` for testing on this machine (paste this; I am not permitted to create env files)

`.env.local` is git-ignored and never deployed. Keep the DataForSEO login and password in `.env`. Restart `npm run dev:real` after editing.

```dotenv
LOCAL_INTEL_PROVIDER=dataforseo
# sandbox = free sample data; live = real Google Maps results and real credit
LOCAL_INTEL_DATAFORSEO_ENV=live
LOCAL_INTEL_TEST_GUARD=on
# Only this business can make a real scan: Sunrise Medical Store Jogipur (Green Leaf Center is cmwyqe06u0007cu03idteq1ch)
LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS=cmx2zo2gz00021b03ff3fjsbw
LOCAL_INTEL_TEST_BUDGET_USD=0.80
LOCAL_INTEL_TEST_MAX_POINTS=25
LOCAL_INTEL_TEST_MIN_BALANCE_USD=0.20
LOCAL_INTEL_MONTHLY_CAP_USD=2.50
LOCAL_INTEL_DAILY_CAP_USD=0.50
LOCAL_INTEL_LIVE_PAUSED=false
LOCAL_INTEL_STORE_COMPETITOR_IDENTITY=false
```

To go back to free sample data, set `LOCAL_INTEL_DATAFORSEO_ENV=sandbox` or delete the file. To rehearse the production
experience on a laptop, set `LOCAL_INTEL_TEST_GUARD=off` (no tick, no limits card); the caps and the pause switch still apply.

### Production settings (the deployed environment)

`LOCAL_INTEL_PROVIDER=dataforseo`, the login and password, `LOCAL_INTEL_DATAFORSEO_ENV=live`. Do **not** set the test fences.
Before taking customers set `LOCAL_INTEL_DAILY_CAP_USD` (the platform's real daily limit) and keep an eye on the DataForSEO
balance (the $50 minimum top-up is the owner's decision). Everything else can stay unset.

## Real-data test guide and guardrails (test profile)

**The fences in the test profile (all enforced in the module, not only on the screen):**

| Fence | What it does | Setting |
| --- | --- | --- |
| Allowed list | Only the listed business ids can make a real scan | `LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS` |
| Test budget | Total real spend allowed while testing | `LOCAL_INTEL_TEST_BUDGET_USD` |
| Points per scan | A real scan cannot buy more than this many points; bigger grids are refused and not offered | `LOCAL_INTEL_TEST_MAX_POINTS` (25) |
| Balance reserve | The live balance is read free before every scan; a scan that would leave less than the reserve is refused; an unreadable balance is refused | `LOCAL_INTEL_TEST_MIN_BALANCE_USD` (0.20) |
| Monthly and daily caps | $2.50 a month per business, $0.50 a day for the platform | `LOCAL_INTEL_MONTHLY_CAP_USD`, `LOCAL_INTEL_DAILY_CAP_USD` |
| Scans per keyword per month | The plan's allowance (a leading competitor level: 1) applies to real scans | plan limits |
| Spend tick | A real scan needs a ticked box every time, checked on the server too | on the screen |
| One at a time | One scan per keyword at once; an identical recent real scan is shown again, not bought again | built in |
| Kill switch | `true` stops all real buying at once (restart to apply) | `LOCAL_INTEL_LIVE_PAUSED` |
| Visible limits | The real-data screen shows the balance, the budget used and left, the point limit and the reserve | on the screen |

**To test on real data** (the owner decides when; nothing real is bought until a scan is ticked and started):

1. `.env`: `LOCAL_INTEL_DATAFORSEO_ENV=live`, `LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS=<business id>` (Sunrise Medical Store Jogipur is
   `cmx2zo2gz00021b03ff3fjsbw`, Green Leaf Center is `cmwyqe06u0007cu03idteq1ch`), `LOCAL_INTEL_TEST_BUDGET_USD=0.80`.
   Restart `npm run dev:real`.
2. Open **Tools, Reports, Maps ranking**. The amber "Real data: your test limits" card shows the balance and the limits.
3. Tap **Set up from Google**. It reads your connected profile (free) for the place ID, the map location, the language and the
   country, and builds keywords from your category and city (for example "pharmacy near me"). Nothing to type. (The hand-entry
   form below it is only for a listing Google returns no map location for.)
4. Tick the box, tap **Scan now** (about $0.015; the grid is already set to 5 × 5 while testing). It takes a few minutes on DataForSEO's standard queue; the page updates by
   itself while open. Compare the map with what you see searching on Google Maps near the business.
5. Scan once more later (a different day) to see **Before and after**.

**What a real result proves, and what it does not:** it proves the place ID match, the heat map and the true price. It is one
scan of one keyword; do not read a trend from it.

**Not built yet (so you are not surprised):** a per-business or per-plan switch for the agent's automatic scans (today one setting,
`LOCAL_INTEL_AUTO_SCAN`, turns them on for everyone, off by default); Business Info, profile refreshes and 30-day review and photo
growth (slice 8); keywords from the Google search keywords the app already reads (today they come from the category and city);
AI visibility, search volume, the monthly report and the free audit (slices 9 to 12).

**Google read (shared code, additive):** the Google location read now also asks for the listing's map location, language and
country. They are optional extras that appear only when Google returns them, and are not part of what the profile change guard
watches. A read-only check on 2026-12-01 confirmed Google returns all three for Sunrise Medical Store (language comes back as
"en-GB", which is reduced to "en").

## How to see it in the app

1. Settings in `.env`: `LOCAL_INTEL_PROVIDER=dataforseo`, the login and password, and `LOCAL_INTEL_DATAFORSEO_ENV=sandbox`.
2. Run `npm run dev:real` (it applies the migration and starts the worker). If you use `npm run dev`, no worker is needed:
   the page itself runs the scan steps while it is open.
3. Open **Tools, then Reports, then Maps ranking** (`/tools/maps`), or the **Competitor scan** tile on the Tools page.
4. Fill in the setup card. The Google place ID is filled from the connected profile; the map location is pasted from Google
   Maps (right-click the business, tap the two numbers); confirm the country; choose the language; add keywords; save.
5. Tap **Scan now**. In sandbox mode it is free and shows a **Sample data** note: the sandbox returns one generic list at
   every point and your business is not in it, so every square reads "not found". That proves the flow, not your ranking.
6. For a **real** scan (spends the test credit, only with the owner's OK): set `LOCAL_INTEL_DATAFORSEO_ENV=live`,
   `LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS=<business id>` and `LOCAL_INTEL_TEST_BUDGET_USD=0.80`, restart, choose a **5 × 5** grid
   (about $0.015) and scan once. The cost is shown beside the button before you press it.

## What was built in stages 3 to 5

```text
src/server/local-intel/
  config/caps.ts, live-guard.ts       the approved caps; the live-test guard (list of businesses, test budget)
  core/spend.ts                       decideSpend: sandbox free; live must clear guard, list, test budget, monthly, daily
  core/scan.ts                        run statuses, when a run is finished, poll timing, correlation key
  store/                              Prisma repositories with an injected db: subjects, scans, spend snapshot (one advisory lock)
  jobs/request-scan.ts                checks, prices from the provider's table, reuses an identical live scan, reserves money
  jobs/scan-step.ts                   one resumable step: claim, submit, record, collect, close or ask to run again
src/server/local-intel-app/           the glue: runtime, job handler, loader, actions, form parsing, view model
src/components/local-intel/           the Maps ranking screen (grid, setup card, scan panel, competitors, poller)
src/app/(app)/tools/maps/page.tsx     the thin page
prisma: LocalIntelSubject, LocalIntelRun, LocalIntelGridPoint, LocalIntelLedger (additive, no foreign keys to our tables)
```

Outside the module, these existing files were touched (all small and additive): `src/server/jobs/handlers.ts` (registers
the scan-step job in the quick lane), `src/components/reports/reports-nav.tsx` (the Maps ranking tab),
`src/components/app/utility-tools-catalog.ts` (the Competitor scan tile is live), `prisma/schema.prisma` and its migration,
`eslint.config.mjs`, `package.json`.

**One question for DataForSEO support** (ADR 0044): "May we store the business names, addresses, ratings and review counts
returned by your Google Maps and Business Data APIs in our database and show them to the business owner who ordered the
scan, inside our paid software? Is there a retention limit?" Until they answer in writing, real scans keep only place IDs and numbers.

## Sandbox contract run (2026-11-30, free, sample data)

`LOCAL_INTEL_DATAFORSEO_ENV=sandbox npm run local-intel:sandbox-contract` (opt-in; never part of `npm test`; sandbox host
only; no balance call; prints statuses and shapes only). Result: the three submitted points were all `accepted`, reported
cost 0, the sandbox **echoes our tag** on every task (3 of 3, all matching what we sent), and each finished search returned
**100 Maps items, all with a place id** although we ask for depth 20. Scoring already skips items beyond the depth and counts
them. This closes the worry that the sandbox would not echo tags and force every batch to "unknown". It proves reach and
shape only; it says nothing about real values.

## Notes for slice 3 (spend ledger and live guard)

- **Settle from the submit cost only.** `CollectOutcome.reportedCostMicroUsd` reads the cost on `task_get`; until R1 shows
  what that field means (free, or an echo of the submit cost), adding it to the submit cost could count a point twice.
- **The reference client's cost tripwire lives in one provider instance.** The factory builds a new provider on each call,
  so "stopped for good" lasts only as long as that instance. Build the provider once, or persist the trip.
- Caps A and B are approved (owner, 2026-11-30): $2.50 a month per business and $0.50 a day for the platform while testing.
  They go into `config/` as settings, not literals in logic.

## Known limits and honest notes

- Prices are **vendor-stated, not yet proven**. They become `verified` only after the real test ladder (R1).
- `DataSource` contains the literal `"sandbox"` because rule 17 requires every row to say sandbox or live. That is the only
  non-comment mention of the word outside the vendor folder.
- The monthly estimator counts whole runs (4 profile refreshes, not 4.3 weeks), so its figures are slightly lower than the
  plan's rounded ones. With Grok, Llama and Claude assumed at $0.0106 it gives about $1.80 against the plan's $1.81.
- Competitor names and addresses flow through the core unchanged; **whether they may be stored** is the slice 0 terms
  decision. The store layer (slice 4) must apply it (rule 21).

## For slice 4 (the jobs) and later

- The wall's allowlist is empty. The lint block and `boundary.test.ts` both reject every `@/` alias, including
  `@/generated/...` that rule 1 allows. When a slice needs `@/server/jobs/types` or the generated Prisma types, loosen
  **the lint block and the test together** and name the exception in both.
- No environment variables exist yet (`.env.example` is unchanged on purpose). Slice 2 adds the `LOCAL_INTEL_*` ones.
- The numbers in `config/limits.ts` are proposals until the owner approves the section 8 defaults.

## Next

Slice 2: the `LocalDataProvider` port, capabilities, environment factory (fails closed), the DataForSEO backend (live and
sandbox as one backend), the free reference client and location registry, and the test replica. See the plan, section 5.

## Competitor analysis (2026-12-12)

On the Maps ranking screen: "You and the businesses above you" (stars and review counts for you and the three that outrank you
most) and "What to do next", each step linking to the screen that does it. Rules: `local-intel-app/competitor-analysis.ts`.
It reads only what a scan already bought plus synced reviews, so it adds no API cost.
