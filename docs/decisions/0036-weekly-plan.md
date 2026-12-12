# 0036. A weekly plan of four habits, counted from real data

Status: Accepted (product owner, 2026-11-20: "I want users to do every week tasks, so that they
understand the value of the app, meaningful for visibility and helpful for Google Business").
Builds on [0033](./0033-local-visibility-score.md).
Date: 2026-11-20

## Context

A one-off to-do list ends, and a score that can sit at 100 gives no reason to return. Research
(all second-hand or practitioner opinion unless noted): Whitespark's 2026 practitioner survey
weights Google Business Profile signals about 32% and review signals about 20% (an opinion poll,
not a measurement of Google); Proserpio and Zervas (Marketing Science, 2017) found hotels that
began replying to reviews got about 12% more reviews and +0.12 stars; Google's own figures, as
relayed by Whitespark, link regular updates to 5x more reviews and photos to 42% more direction
requests. Google gives no posting or photo cadence, and posts are not shown to be a ranking
factor. Goal-gradient and endowed-progress effects have research behind them; streak-driven
engagement is mostly opinion and can push people to do the minimum.

## Decision

1. **A weekly plan of four habits** on Home ("This week"), resetting every Monday in the
   business's time zone (the post autopilot's zone, default Asia/Kolkata):
   - *Reply to your reviews*: done when no review has waited over 2 days without a reply.
   - *Ask for a review*: done when a new review arrived this week, or the review link was opened
     this week. Worded exactly so ("Your review link was opened"): an open does not prove a
     customer was asked, and the owner opening it counts.
   - *Add a photo*: a photo of the owner's went out through FoundNearBy this week, or the worker saw
     one on Google.
   - *Post an update*: same for posts. Framed as "stay active", never as a ranking boost.
2. **Counted from data, never self-ticked.** Reviews and the review link from our database; photos
   and posts from what was sent this week plus what the worker read from Google.
3. **One week function.** `weekStartOf` is the only place the week is defined; Home and the worker
   scan both call it, so a week is never done in one and not done in the other. Boundary cases are
   tested (Sunday 23:30 IST, Monday 00:30 IST, a UTC day that is a different IST week, a
   daylight-saving change).
4. **Weeks in a row, gently.** A week is on track at 3 of 4. One missed week does not break the
   count; two in a row do. The week in progress is never a miss. Shown only from two weeks.
   No "streak lost" messaging.
5. **Locked until verified.** An unverified listing has no plan (its reviews, posts and photos are
   paused, ADR 0032). Such weeks are never recorded, so they never count as misses.
6. **No repeated jobs.** The habits cover six score checks (replies, stale reviews, recent
   reviews, fresh photo, fresh post, post volume). "Other fixes" leaves those out; the score, the
   hero's "N fixes to reach 100" and the full score page still count all of them, so every number
   reconciles one tap away.
7. **Points are honest.** A habit shows "+N points" only while its score check is failing and it
   moves the score directly. "Ask for a review" has none: one review does not pass the 3-in-90-days
   check, so the card says reviews build the score over time.
8. **Daily value comes from events, not invented chores**: a new review to reply to, and numbers
   that moved. The research does not support daily posting or photos.

## Consequences

- `Business.optimizationScan.stats` gains the newest photo and post times and a 12-week history;
  every new field has its own default, so scans stored before this still read back.
- A scan after a confirmed change refreshes the week, so doing a habit shows the same day.
- Not built: a weekly email or WhatsApp summary (email provider decision deferred); a chosen
  rest week; per-habit reminders.
