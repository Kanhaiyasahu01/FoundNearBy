# Getting started

Goal: from a fresh clone to a running app, a running worker, and green tests,
in about 20 minutes.

## What you need

- Node 24 and npm
- Docker (for Postgres and Redis)
- A Google OAuth client for sign-in (`AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`);
  without it you can open the marketing site but cannot sign in

## First run

```bash
cp .env.example .env          # then fill the values below
npm install                   # also runs `prisma generate`
npm run db:up                 # Postgres 17 on localhost:5435
npm run redis:up              # Redis 7 on localhost:6381 (optional but recommended)
npx prisma migrate deploy     # apply migrations to the dev database
npm run dev                   # the web app on http://localhost:3000
npm run worker                # in a second terminal: background jobs
```

Ports are deliberately 5435 and 6381 so they never clash with a Postgres or
Redis you already run on 5432 / 6379, or with another Postgres on 5433.

After you change `prisma/schema.prisma`: create the migration
(`npm run db:migrate`), regenerate the client (`npm run db:generate`), and
**restart `npm run dev` and `npm run worker`**. A running process keeps the old
generated client and fails with confusing validation errors until restarted.

## Minimum `.env`

| Variable | Needed for | Notes |
| --- | --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | everything | Local Docker values are in `.env.example`. With a pooler (Supabase), `DATABASE_URL` is the pooled URL and `DIRECT_URL` the direct one used for migrations only |
| `AUTH_SECRET` | sign-in | `openssl rand -base64 32` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | sign-in | Google sign-in is the only login method |
| `ADMIN_EMAILS` | admin console | Comma-separated emails that become ADMIN on sign-in. Grants only, never revokes |
| `GBP_PROVIDER` | "Import from Google" | `local` (offline fake, easiest), `sandbox`, or `google`. Unset = feature off. See [gbp-channel.md](./modules/gbp-channel.md) |
| `REDIS_URL` | instant job delivery | e.g. `redis://localhost:6381`. Unset = the worker polls Postgres instead. See [background-jobs.md](./modules/background-jobs.md) |
| `QUEUE_PREFIX` | shared Redis | Defaults to `foundnearby`. Use a different value per environment on a shared Redis |
| `CRON_SECRET` | `/api/jobs/run` | Unset = the route returns 404 (closed). Scheduler also fans out due review syncs (~45m). Needed only if a scheduler calls it |
| `DEV_RESET_EMAILS` | Account "Test tools: start over" | Comma-separated sign-in emails allowed to use it in PRODUCTION. Unset = nobody in production. Outside production (dev, tests, demos) every signed-in owner sees it. Deletes only FoundNearBy's copy of the active business; never changes the real Google listing. See [onboarding-and-profile](./modules/onboarding-and-profile.md#test-tool-disconnect-and-start-over) |
| `WORKER_LANES` | worker | `quick`, `heavy`, or both (default both) |
| `HELP_WHATSAPP_NUMBER` | onboarding help button | Unset = button hidden |
| `IMAGE_STORE`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | post photo upload | `IMAGE_STORE=cloudinary` plus a free Cloudinary account's three values. Unset or partial = upload off, "paste a photo link" still works. Server-only. See [pilot-and-media](./modules/pilot-and-media.md#post-photos-imagestore-adapter) |

Sandbox and real-Google variables (`GBP_SANDBOX_*`, `GBP_GOOGLE_OAUTH_*`,
`GBP_TOKEN_ENCRYPTION_KEY`) are explained inline in `.env.example`. Secrets stay
server-side; never prefix a secret with `NEXT_PUBLIC_`.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js dev server (Turbopack) |
| `npm run build` / `npm start` | Production build and server |
| `npm run worker` | Background worker (loads `.env` itself; `tsx`) |
| `npm run lint` / `npm run typecheck` | ESLint and `tsc --noEmit` |
| `npm test` | Unit and integration tests |
| `npm run test:unit` / `npm run test:integration` | One project at a time |
| `npm run test:smoke` | Post-deploy checks against a running URL (needs `SMOKE_BASE_URL`) |
| `npm run test:ci` | Lint, typecheck, then tests: what must pass before you push |
| `npm run db:up` / `redis:up` / `db:down` | Start / stop the Docker services |
| `npm run db:migrate` / `db:generate` / `db:studio` | Prisma migration, client, visual DB browser |

## Try the product end to end

1. Open http://localhost:3000, choose **Sign in**, and sign in with Google.
2. Onboarding starts. With `GBP_PROVIDER=local` you can pick **Import from
   Google** and choose one of four invented businesses; otherwise enter details
   by hand (three short steps). See [onboarding-and-profile.md](./modules/onboarding-and-profile.md).
3. You land on **Home**. A first free visibility audit starts by itself; open
   **Tools → Free visibility audit** to see it ([audit.md](./modules/audit.md)).
4. With Google connected and a profile that differs from the listing, a
   suggestion appears under **Actions**. Edit if you like, then **Approve and
   send**. Watch the status move to *Confirmed* ([action-spine.md](./modules/action-spine.md)).
   Keep `npm run worker` running while you do this.

## Tests

```bash
npm run test:ci           # lint + typecheck + unit + integration (DB tests skipped)
```

Database integration tests refuse to run unless the database name ends in
`_test`. One-time setup of a test database:

```bash
docker exec foundnearby-postgres createdb -U foundnearby foundnearby_test
DIRECT_URL="postgresql://foundnearby:foundnearby@localhost:5435/foundnearby_test" npx prisma migrate deploy
DATABASE_URL="postgresql://foundnearby:foundnearby@localhost:5435/foundnearby_test" npm run test:integration
```

Details and conventions: [testing.md](./testing.md).

## Where to look first in the code

| Question | Look here |
| --- | --- |
| What does a page do? | `src/app/**/page.tsx` is thin; it renders a view from `src/components/**` |
| Where is the business logic? | `src/server/<feature>/` (no React) |
| Where is shared infrastructure? | `src/lib/` (Prisma client, Redis, encryption) |
| How are jobs defined? | `src/server/jobs/handlers.ts` (registry) and the feature's `*-jobs.ts` |
| How do agents draft text? | `src/server/llm/` (OpenRouter gateway); set `OPENROUTER_API_KEY` |
| What are the rules I must follow? | `AGENTS.md` and `.cursor/rules/` (the short list is in [architecture.md](./architecture.md)) |

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `DATABASE_URL is not set` from `npm run worker` | The worker script loads `.env`; make sure the file exists in the repo root |
| `PrismaClientValidationError` after pulling | Schema changed. `npm run db:generate`, then restart dev server and worker |
| Worker prints `mode=postgres poll` | `REDIS_URL` is missing; jobs still run, just with a short polling delay |
| Actions stay "Approved, waiting to run" | The worker is not running (or the job type has no lane). Start `npm run worker` |
| Port 5435 / 6381 already in use | Another container uses it; stop it or change the host port in `docker-compose.yml` and your env |
| Sign-in redirects back to login | `AUTH_SECRET` or Google OAuth redirect URI mismatch |
