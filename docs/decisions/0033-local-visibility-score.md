# 0033. One Local Visibility Score on Home, scanned by the worker

Status: Accepted (product owner, 2026-11-20: replace "profile strength" with something that
brings owners back every day; chose the name "Local Visibility Score"; asked for one overall score
covering profile, visibility and AI/automation, with a few smaller scores underneath).
Date: 2026-11-20

## Context

Home showed "profile strength" (96% for a profile that was only complete), three small tiles
(Optimization, Automation, Reviews) and, further down, the Google performance numbers. The owner
pointed out that a high number makes people feel finished and stop using the app, and that the
real numbers (calls, directions) should be prominent.

Research (vendor-reported): a leading competitor says its Optimization Score is deliberately hard to push past
90% and lists pending work as "My Tasks"; Localo scores 17 automated checks weekly and turns
them into tasks; Birdeye shows the listing score with its change over a period. Practitioner
sources rank calls and direction requests above website clicks, and views last.

## Decision

1. **One overall score, our own checklist** (`optimization/rules.ts`): 25 checks over profile and
   contact, categories, content, hours, photos, reviews, posts, **automation** (does the agent
   answer good reviews on its own; are auto posts on) and **visibility** (customer actions on
   Google not falling sharply). Severities give points (20/10/5/2); the score is points earned
   over points of the checks that could be read. 100 means everything we check is in good shape;
   real listings land below it (Harsh 82). The weights are ours, stated as such; the owner will
   keep tuning them.
2. **Rules are versioned** (`RULES_VERSION`, now 2). Each stored day carries the version it was
   scored with, and the weekly change only compares days of the same version, so changing a rule
   or a weight never shows up as a fake "+7 this week". After a version bump the change appears
   again from the second day.
3. **The automation rules reward only what is safe:** "4 and 5 star replies go out on their own"
   (the only thing ADR 0027 allows to send without a tap) and "auto posts on" (drafts still wait
   for approval). The default AI-with-approval mode is not rewarded, so the rule does not pass
   for everyone. The visibility rule is low weight, follows Google's numbers (which lag 2 to 3
   days), and is not checked when the numbers are too small to compare or Google cannot be read.
4. **Honest states:** no score before the first scan, none while the listing is unverified, none
   when under half the checks could be read. Never 0, never a number from a handful of rules.
5. **The daily hook is the task, not the number.** Home leads with "Today": the top failing
   check with the points it adds, review replies waiting, and the next fixes. The weekly change
   shows once there are two scored days of the same rules version.
6. **Four small scores under the hero**, each counting something real and saying what in its hint:
   *This week* (things sent to Google in 7 days), *Customer actions* (calls + directions + website
   clicks, last 28 days, against the 28 before), *Automation* (replies and posts, 0 / 50 / 100%),
   *Reviews* (average rating, count, % replied). None repeats the hero's weekly change. These are
   my definitions of "weekly, monthly, automation, reviews", and the owner may change them.
7. **Scan in the worker, read on Home.** The scan runs at the end of `gbp.detect` and after a
   change is confirmed on Google; Home reads the stored JSON (`Business.optimizationScan`, with
   a 60-day score history and the customer-action totals inside it, so no extra table). No Google
   call for the score in a page.
8. **No "searchability" or rank claim:** the rank and keyword provider is deferred.
9. The free audit keeps its own score, renamed "Audit score" on Home so two visibility scores
   never sit together.

## Consequences

- One migration (two nullable columns on `Business`); nothing to backfill, the first scan fills it.
- Old Home modules (`dashboard/scores.ts`, `optimization/suggestions.ts`) are no longer used; the
  strength meter file was removed, the other two stay until cleaned up.
- Changing a weight changes every owner's score. Bump `RULES_VERSION` in the same change and say
  so in release notes.
