# Auth and roles

**Purpose:** let a person sign in with Google, know who they are and what they
may do on every request, and never let a bad session grant access or loop.

**Code:** `src/auth.ts`, `src/server/auth/`, `src/app/api/auth/[...nextauth]/`,
`src/app/login/`, `src/components/auth/`.

## How sign-in works

- **Auth.js (`next-auth` v5)** with the Prisma adapter and **database sessions**
  (the session cookie is a token that points at a `Session` row; there is no JWT
  to forge or to go stale).
- **Google is the only login method.** The Google provider is registered only
  when both `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set. Sign-in asks for
  profile only; the Google Business Profile scope is a *separate* consent step
  with its own client ([gbp-channel.md](./gbp-channel.md)). The two credentials
  are never mixed.
- On every session read, the callback copies `id` and `role` from the database
  user into the session (`parseRole`, so a bad value becomes the least role).

## Roles

| Role | Who | Lands on |
| --- | --- | --- |
| `OWNER` | Business owner (default for every new sign-up) | `/dashboard` |
| `AGENCY` | Partner managing client businesses | `/dashboard` |
| `ADMIN` | FoundNearBy staff | `/admin` |

`ADMIN_EMAILS` (comma separated) is a bootstrap: on sign-in those emails become
`ADMIN`. It can only **grant**; it never revokes or downgrades anyone.
(`src/server/auth/promote-admin.ts`)

## Getting the current user: one lookup per request

`getSessionUser()` (`src/server/auth/session.ts`) is wrapped in `React.cache()`.
Every component and action that needs the user calls it; the database is hit once
per request. It first awaits `connection()` because Auth.js uses crypto, which is
non-deterministic during Next's prerender; that is why anything calling it lives
inside a `<Suspense>` leaf.

Never call `auth()` directly from several components. Use the cached function.

## Guards

- `requireUser()` sends a guest to `/login`.
- `requireRole([...])` also redirects a signed-in user with the wrong role to
  **their own home** (`homePathForRole`), never to a dead end.
- **Redirects must terminate.** An unknown or missing role parses to `OWNER`, and
  a guard's fallback is always a route that role may open, so two guarded routes
  can never bounce a user between each other.
- Guards are called inside **every server action and data loader**. Hiding a
  button is not authorization.

Business routes allow `OWNER` and `AGENCY`; `/admin` allows `ADMIN` only. The
admin module (`src/server/admin/user-stats.ts`) does not authorize on its own;
its caller must already have passed `requireRole([ADMIN])`.

## Failure modes

| Situation | Behaviour |
| --- | --- |
| Google env vars missing | Login page has no working provider; the rest of the site still renders |
| Expired or unknown session | Treated as a guest, redirect to `/login` |
| Wrong role on a route | Redirect to that role's home |

## Tests

`__tests__/unit/server/auth/roles.test.ts` (role parsing, home paths).
Guest redirects for every private route are in the smoke suite
(`__tests__/smoke/guest.test.ts`).
