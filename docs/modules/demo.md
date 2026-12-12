# Reviewer demo

**Purpose:** let someone use the whole product in one click, with no Google account and no business of their own.

**Code:** `src/server/demo/`, `src/server/channels/gbp/demo/`. Decision: [ADR 0046](../decisions/0046-demo-workspaces.md).

## How it works

1. `DEMO_LOGIN=on` shows "Try the live demo" on the home hero and the sign-in page.
2. Each click creates a new user, a workspace whose id starts with `demo_`, and a sample dental clinic in the
   `DemoListing` table. It is imported through the same code as a real Google import, so drafts, score,
   findings and approvals are produced by the real jobs.
3. Every Google call for a `demo_` workspace goes to the demo provider (`routing.ts`). It stores approved
   changes, so the verify step reads them back and shows "Confirmed".
4. Ranking screens show two seeded sample scans. New scans and setup changes are refused.
5. Demo workspaces are deleted after two days (on the next demo start). At most 200 are created per day.

A banner on every signed-in screen says the data is sample data.

## What is real in a demo

AI drafting (OpenRouter) and photo storage (the configured image store) are real and can cost money. Set
`OPENROUTER_DAILY_CALL_LIMIT` to cap AI calls per business.

## Showing a real business

On the same server, sign out and use "Continue with Google". That needs `GBP_PROVIDER=google` and its OAuth
settings. Without them the demo still works and real workspaces see that Google is not set up.

## Test

`__tests__/unit/server/demo/demo-provider.test.ts`. By hand: start a demo, open Actions, approve a reply, and
check it becomes "Confirmed".
