# Local Visibility Score and Home

**Purpose:** give an owner a reason to open the app every day: one score for how complete,
active and automated the listing is, this week's four habits, and the real numbers from
Google. It replaced the old "profile strength" ring (which read as "done" at 96%) and the three
small tiles.

**Decision records:** [ADR 0033](../decisions/0033-local-visibility-score.md) (score),
[ADR 0034](../decisions/0034-four-tabs-tools-hub.md) (what Home is and what moved to Tools).

## What Home shows (top to bottom)

1. **Hero:** business, verify chip, the **Local Visibility Score** ring (0 to 100) with this
   week's change and "N fixes could add up to +X", then **four small scores**:
   - *This week*: things sent to Google in the last 7 days (replies, posts, photos, profile
     updates). Counts `Action` rows with `submittedAt` in the window and status SUBMITTED or VERIFIED.
   - *Customer actions*: calls + direction requests + website clicks, last 28 days, with the
     change against the 28 days before. Read by the worker scan and stored, so Home makes no
     Google call. A dash while unverified.
   - *Automation*: 0 / 50 / 100%: replies to 4 to 5 star reviews go out on their own, and auto
     posts are on. Read live from the saved settings.
   - *Reviews*: average rating, count and % replied, from the synced `Review` table.

   These four are my definitions of "weekly, monthly, automation, reviews". The owner may change them.
2. **Needs you** (only when something waits for approval).
3. **This week** (`week-card.tsx`, [ADR 0036](../decisions/0036-weekly-plan.md)): the weekly
   plan, then up to three **other fixes**, then "See all N fixes · M points to reach 100".
   - *The plan* is four habits reset every Monday (Asia/Kolkata unless the autopilot zone says
     otherwise): reply to your reviews (none waiting over 2 days), ask for a review (a new review
     this week, or the review link opened), add a photo, post an update. Counted from real data, never
     self-ticked. 3 of 4 is "on track"; "N weeks in a row" shows from two (one missed week is
     forgiven, two in a row end it). Locked, with no habits, until the listing is verified.
   - *Other fixes* leave out the six score checks the habits cover (`WEEKLY_COVERED_RULES`), so a
     job never appears twice. The hero and the link still count ALL checks: "8 fixes, 18 points to 100".
   - Home shows few on purpose; the hero's score line and the link open the **full score page**
     (`/tools/score`, `score-view.tsx`, also a tile under Tools, Analytics): every fix with its
     points, what passes, what is not checked yet, and when it was last checked. Stored scan only.
4. **How customers found you:** calls, directions, website clicks, each against the previous 28
   days, then views as a smaller line (`home-numbers.tsx`).
5. The Insights rail: recent agent activity, profile health, free audit. Every tool lives under
   the Tools tab now.

## The score (`src/server/optimization/rules.ts`, pure)

25 checks over the listing, each with a severity (critical 20, high 10, medium 5, low 2 points).
The score is points earned over points of the checks that could be read. These weights are OUR
rules of thumb (adapted from an MIT checklist), not Google's and not a leading competitor's (unpublished). Areas:
profile, contact, categories, content, hours, photos, reviews, posts, **automation**, **visibility**.

- A check whose data could not be read is **not checked** and left out, never counted as a pass.
- Fewer than half checked gives **no score** ("not enough data yet").
- A listing Google reports as **unverified has no score**: its photos, posts, attributes and
  numbers are not read (ADR 0032), so a number would mislead. Verification is the first task.
- Description, phone and similar fields are Google-owned (ADR 0031): their tasks send the owner
  to Google (`FIX_ACTIONS` in `home-model.ts`).
- Automation rules reward only what is safe: replies to 4 to 5 stars sent without a tap (what
  ADR 0027 allows) and auto posts on (drafts still need approval). Customer actions is low weight,
  follows Google (2 to 3 days late) and is not checked when the numbers are under 10.

### Changing the rules

Every change to a rule or weight must bump `RULES_VERSION`. The stored history keeps the version
of each day, and the weekly change compares only days of the same version, so a rule change never
shows up as a fake gain or loss. Tests cover it (`rules.test.ts`).

## Where it runs

- `gatherScanInputs` (`scan-inputs.ts`) reads the live listing, and for a VERIFIED listing its
  attributes, photos, posts and the two 28-day performance reads, plus stored reviews and the
  saved automation settings. Run in the worker only.
- `runOptimizationScan` (`scan.ts`) stores the result in `Business.optimizationScan` (scan,
  first-failed dates for due dates, one score per day with its rules version, last 60 days, and
  the customer-action totals).
- It runs at the end of **`gbp.detect`** (daily, after a save, "Check again", at sign-in) and
  right after an approved change is **confirmed on Google** (`gbp.verify`), so the score moves
  the same day the owner acts. A scan failure is logged and never fails the job.
- Home only **reads** (`loadHomeScore`: the stored scan, the saved settings, synced reviews and
  two counts). No Google call in the page render. Before the first scan Home says "Checking your listing…".

## Numbers from Google

`loadPerformanceInsights` makes two Performance reads in parallel (last 28 days, and the 28 days
before, `previousPerformanceRange`) and `describeMetricChange` words the difference. Small numbers
show plain differences ("+1"), never percentages. If the earlier read fails the numbers still
show without a change. Google reports these about 2 to 3 days late.

## Your findings (the first-run report, `/findings`)

The competitor-style flow: connect Google, watch the check run, read what was found and who fixes what,
choose weekly work, then Home. Code: `src/server/optimization/findings-model.ts` (pure),
`findings.ts` (loader), `src/components/findings/`, route `src/app/(focused)/findings`.

- **Where it starts (owner decision, 2026-11-26: keep the old flow).** Connecting Google still lands on Home,
  as before. While the first check is on its way Home shows **Running your findings…** with a bar that moves
  continuously (`running-findings-banner.tsx`, CSS `.findings-bar`, still under reduced motion) and refreshes
  itself every 3 seconds for about two minutes; the score and to-do list replace it the moment the check is
  stored. The banner shows only while Home has no stored check AND a `gbp.detect` job is queued or running
  (`isFirstCheckRunning`), so it never spins for nothing and never shows for a business without Google.
  `/findings` is not a landing page: it is the report, reachable from the "since your first check" card on Home
  and a link on `/tools/score`. A business with no connected Google listing is sent to Home from it.
- **States.** *Checking* (no stored scan yet: the page refreshes itself for about a minute and always offers
  Home), *unverified* (no score; verify link and the free audit), *limited*, and the report.
- **The report.** Score and points available; facts read from Google and the review sync (customer actions
  28 days against the 28 before, rating, replies, reviews waiting over a week); then every failing check in
  one group, decided from the FINAL task and from what really runs (`classifyFinding`): *Ready for your OK*
  (a draft already waits), *FoundNearBy prepares these* (improvements or auto posts really run; replies are
  drafted by the review sync), *Turn on weekly work and FoundNearBy prepares these* (the one tap can start it;
  never shown with the AI off), *Quick fixes you can do now* (in the app), *Fix on Google* (details Google
  owns). Then "how it keeps improving" (daily, weekly, Monday plan, approvals) said only as far as it runs,
  and the existing "Turn on / Not now" card while that choice is open.
- **Since your first check.** `StoredScan.baseline` is taken ONCE at the first scan that has a score and kept
  past the 60-day history trim: score, rules version, and the ids of the checks that failed. The card shows
  the score change (hidden when the rules version changed since) and the checks that failed then and pass now
  (counted by id, so it survives a rules change). It always names the date, because a business whose first scan
  predates this field gets its baseline from its next scored scan. Shown on Home only when something changed.
- **"Fix on Google" link.** For the checks the owner changes on Google (`edit_on_google`, `write_description`)
  the button opens Google's search result for the business (`googleSearchUrl`: name plus city, unless the name
  already has the city; `withGoogleSearchLinks`), where an owner signed in to the managing Google account sees
  the business panel with its edit controls. The generic Business Profile manager URL redirected somewhere else.
  Verification keeps its own link, and a waiting draft still opens the draft.
- **What it never does.** No revenue or opportunity estimate, no claim that a fix caused more calls, no rank
  or competitor numbers (not built). Every sentence comes from the stored scan or the synced reviews.

## What Home shows right after connecting (2026-11-26)

Competitor pattern (vendor-reported): a leading competitor's report puts Google's calls, directions and website clicks next to the
actions it completed; Localo compares visibility with earlier checks and lists weekly tasks by impact; BrightLocal
says Google's Insights are best used to compare a listing with ITS OWN earlier trend, not with an average (its
only published averages are from 2019). So the rule here is own previous 28 days, effort shown beside the numbers,
no benchmark. Code: `startup-insights-model.ts` (pure), `startup-insights.ts` (loaders), cards in
`src/components/dashboard/`.

- **Performance message** (`PerformanceStoryBlock`, above the numbers on "How customers found you"): up, steady,
  down or "still building", from calls + directions + website clicks against the 28 days before, then what
  FoundNearBy sent to Google in the same 28 days, then why to keep going (open fixes and their points) and a button
  to the top open fix (or the score page). It says what moved, never why: no "because", no benchmark. A drop is
  stated plainly.
- **Honest numbers.** A "view" is a time the listing was SHOWN, so the wording is "shown N times", never "N people",
  and it says Google counts one person on Search and on Maps twice. "Calls" are taps on the call button (the caption
  says so). The ratio "one action for every N times shown" appears only for a real N of 2 or more (and 50+ shown);
  otherwise the two numbers stand alone.
- **Not enough data yet.** The earlier 28 days must have at least `CUSTOMER_ACTIONS_MIN_PREVIOUS` (10) actions to call
  a change a trend: the SAME constant the score's `customer_actions` check uses, so they cannot disagree. Below it
  the card says "still building"; with no actions at all it shows a sentence, never a row of zeros.
- **Where customers found you.** Search against Maps and the share on phones, from the four impression metrics the
  live performance read already returns (no new metric; the extra Performance metrics were not confirmed). Top three
  search phrases below it, in their own Suspense leaf (a separate live Google call, never stored; Reports has the
  full list).
- **Your reviews** (`ReviewSnapshotCard`, stored reviews only): rating, how many gave each star, reviews with no
  reply on Google, the oldest waiting (days), and drafts ready for the owner's OK as a separate number. Calm states:
  not verified (the review sync is skipped, so 0 would mean "not read"), not read yet (with a link to the Reviews page
  where "Check reviews" lives), and none yet. Test data is labelled.
- **Services Google lists for your category** (`ServicesGapCard`): `stats.serviceMenu` in the stored scan
  (`offered` = Google's `predefinedServiceNames`, `listed` = the listing's service names, capped 60 and 100, kept when
  the listing cannot be read). The card lists what Google offers that the listing does not show, matched by name
  ignoring case and punctuation ("Home delivery" is NOT matched to "Delivery"). The wording is "add only the ones you
  really offer, skip any you list under another name": a health service claimed but not provided is a false claim.
  The button opens the existing services flow, where each addition is approved first; nothing is sent from the card.
  It also shows for an unverified listing, because the scan reads the listing either way.
- **Not built.** No competitor comparison and no rank (need a data provider), no revenue estimate, no extra Performance
  metrics (conversations, bookings) until the enum is confirmed.

## The "Post an update" habit and posts that are not live yet (2026-11-26)

The habit used to count only posts already sent to Google, so a post waiting for the owner's OK looked like nothing, and
the Ready list called it "goes live Fri 27 Nov", which read as scheduled. Now:
- **Done** when a post went out this week, OR when a post the owner APPROVED is scheduled inside this week
  (`postScheduledThisWeek`: status `APPROVED` or `RUNNING` with `scheduledFor` in the week). Detail: "A post you
  approved is scheduled for this week."
- **Not done** when posts only wait for the owner's OK (`postsWaitingForOwner`): nothing is live and nothing will be
  until they approve. Detail: "2 posts are ready for your OK. A post goes live only after you approve it." The button
  becomes **Review posts** and opens the Ready list.
- The Ready list says **"Post · planned for Fri 27 Nov, 10:00"** (with the date), not "goes live". The Auto posts card
  calls the setting "Posts ready in advance": how many future posts are kept written and waiting for approval.

## "I've done this" on a fix made on Google (2026-11-26)

Google takes about 10 minutes to show a change (`GOOGLE_UPDATE_DELAY_MS`, the same value every read-back uses), so
checking right after the owner fixes something would still see the old profile. A fix the owner makes on Google
(`edit_on_google`, `write_description`; not in-app fixes, drafts or verification) shows **I've done this**
(`FixCheckControl`, Home "other fixes", the score page and the findings report).
- The tap stores a `FixCheck` row (a table, not the scan JSON: the worker rewrites that on every scan) and queues the
  normal `gbp.detect` job with `runAt` = now + 10 minutes (`requestFixCheck`). The id is checked against the stored
  scan and the business comes from the session. Delayed jobs run on a developer machine too: the worker polls the
  database for due jobs (the missing scheduler only affects repeating jobs).
- The fix then says **"Thanks. We will check around 10:42"**; once due, "Checking now"; if the next scan still has the
  fix, **"Google still shows this (checked at 10:45)"** and the button again. When the scan sees it fixed, the fix
  disappears and the row is deleted (also after a day). Approved changes made through FoundNearBy already wait the same
  10 minutes before the read-back.

## Not built / honest limits

- No rank, keyword or "searchability" number: the rank and keyword data provider is deferred, so
  nothing here is a ranking. The visibility number shown is Google's own customer actions and views.
- The weekly change starts empty and appears from the second scored day of the same rules version.
- `src/server/dashboard/scores.ts` and `optimization/suggestions.ts` are no longer used by Home;
  they are left in place with their tests for now.
