# FoundNearBy

Helps every local business get found and chosen: customers ask Google and AI where to go, and FoundNearBy keeps the
Google Business Profile accurate, active and trusted.

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js **16.4.6** (Active LTS), App Router, TypeScript, Tailwind |
| ORM | Prisma **7.10.1** (stable) |
| Database | PostgreSQL via Prisma (`DATABASE_URL` + `DIRECT_URL`) — Supabase, Neon, RDS, or local |
| Auth | Auth.js / NextAuth (`next-auth` v5) + Prisma adapter |

The app depends on **Prisma + Postgres URLs only**. Supabase is optional hosting; swap hosts by changing env vars.

## Setup

```bash
cp .env.example .env
# Fill DATABASE_URL, DIRECT_URL, AUTH_SECRET
# Optional: AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET
# Optional: ADMIN_EMAILS=you@example.com  (these emails become ADMIN on sign-in)

npm install
npm run db:up        # local Postgres in Docker (port 5435)
npm run db:generate
npm run db:migrate   # requires a reachable DIRECT_URL
npm run dev
```

`npm run db:down` stops the database (data is kept in a Docker volume). `docker-compose.yml` pins
the Compose project name to `foundnearby`, so `db:up` finds the same containers and data volumes from
any folder, including a git worktree.
To use a hosted Postgres instead, change only `DATABASE_URL` / `DIRECT_URL`.

### Supabase connection strings

- `DATABASE_URL` — Transaction pooler (port **6543**, often with `?pgbouncer=true`)
- `DIRECT_URL` — Direct connection (port **5432**) used by Prisma migrate / studio

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js (uses `.env.local`: the throw-away test database and fake Google data) |
| `npm run dev:real` | **Everything in one terminal against REAL Google**: Docker (Postgres + Redis), the worker and the web app, on the `foundnearby` database. Overrides only `DATABASE_URL`, `DIRECT_URL` and `GBP_PROVIDER` from the shell; `.env.local` is untouched. Ctrl+C stops the app and the worker; Docker keeps running. It uses your real listings, so read the header of `scripts/dev-real.sh` first. |
| `npm run build` | Production build |
| `npm run lint` | ESLint (Next + stricter TS/React rules) |
| `npm run lint:fix` | Auto-fix ESLint issues where possible |
| `npm run typecheck` | TypeScript `tsc --noEmit` |
| `npm test` | Unit + integration tests (`test:unit`, `test:integration`, `test:smoke`, `test:ci`) |
| `npm run worker` | Background job worker (needs Postgres; Redis optional) |
| `npm run db:up` / `npm run redis:up` | Local Postgres / Redis in Docker |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Create/apply migrations |
| `npm run db:push` | Push schema without migration files |
| `npm run db:studio` | Open Prisma Studio |

## Documentation

New here? Start at **[`docs/README.md`](docs/README.md)**: setup, architecture, data model, one doc per module (including the background worker), decision records, testing, operations, and honest progress.

## Auth

Config lives in `src/auth.ts`. Google OAuth is enabled when both Google env vars are set. Add more Auth.js providers there as needed.
