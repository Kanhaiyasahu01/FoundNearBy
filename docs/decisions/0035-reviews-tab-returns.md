# 0035. Five tabs: Reviews comes back, Tools is in the centre

Status: Accepted (product owner, 2026-11-20: "if review is important then we could have a review
tab as well, as the 4th option"). Supersedes the tab set of
[0034](./0034-four-tabs-tools-hub.md); the rest of 0034 (Home is what needs the owner, Tools
holds every tool with growth first) stands.
Date: 2026-11-20

## Context

ADR 0034 moved Reviews under Tools and left four tabs. The owner then pointed out that reviews
are the most important growth habit (they carry a large share of local ranking signals and the
best-evidenced weekly habit is replying to them, see [0036](./0036-weekly-plan.md)), and asked for
the tab back as the fourth option. With five tabs, Tools is exactly in the centre, which was the
owner's first request.

## Decision

1. Owner tabs on a phone: **Home · Automation · Tools · Reviews · Account** (5). The tab is called
   **Reviews**, the same word Google and every owner uses.
2. The Tools tab lights for `/tools/*` and `/audit/*`; the **Reviews tab lights for `/reviews`**.
3. Badges do not count a job twice: review replies waiting are on **Reviews**; every other
   approval (posts, photos, profile changes) is on **Tools**.
4. The Reviews tile stays first in Tools, Grow your business, as the owner asked earlier.

## Consequences

- Five tabs is the most the bar holds evenly on a phone (about 75px each at 375px).
- Reviews is reachable in one tap from anywhere; the weekly plan on Home links to it.
