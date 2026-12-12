# 0005. All tests live in the root `__tests__/` tree

Status: Accepted
Date: 2026-11-13

## Context

Tests scattered next to source make it unclear what is a fast unit test, what
needs a database, and what runs after a deploy. Next.js route folders also treat
stray files carefully.

## Decision

One root folder with three suites: `unit/` (mirrors `src/` path for path),
`integration/` (several modules; database tests only run against a `*_test`
database) and `smoke/` (read-only post-deploy checks via `SMOKE_BASE_URL`).
Shared fakes live in `__tests__/helpers/`. `npm test` runs unit and integration;
`npm run test:ci` adds lint and typecheck.

## Options considered

- **Co-located `*.test.ts` files.** Easy to find per file, but mixes suites and
  needs ignores in builds and lint.
- **Root tree (chosen).** Clear suite boundaries and one deploy contract.

## Consequences

- A moved or renamed source file moves its test (`git mv`); tests are never
  deleted or skipped to land a change.
- Destructive database tests refuse any database not named `*_test`.
- New guest-reachable routes add a smoke check.

Details: [testing](../testing.md).
