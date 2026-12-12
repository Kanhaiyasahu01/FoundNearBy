#!/usr/bin/env bash
# Run FoundNearBy against REAL Google in ONE terminal: Docker (Postgres + Redis), the web app and
# the background worker. Ctrl+C stops the app and the worker; Docker keeps running (data is kept).
#
#   npm run dev:real
#
# It prepares everything itself, every time, so a fresh pull "just starts":
#   1. starts Docker Desktop if it is not running (macOS) and waits for it
#   2. installs npm packages when package-lock.json changed
#   3. starts Postgres and Redis
#   4. regenerates the Prisma client and applies pending migrations to the dev database
#      (migrations are additive and committed; the dev and test databases both stay current)
#   5. starts the worker and the web app
#
# Why a script: `.env.local` (if you have one) points the app at the throw-away test database and the
# fake Google backend (GBP_PROVIDER=local). This script overrides ONLY those three values for this run,
# from the shell, so `.env.local` stays as it is and `npm run dev` / `npm run worker` still run on the
# test data exactly as before. Google credentials come from `.env` (GBP_GOOGLE_OAUTH_*).
#
# Careful: this uses your real database and your real Google listings. The worker syncs and reads
# Google, and it can send an owner-approved item (for example a post you approved with a schedule,
# or an automatic reply to a new 4-5 star review if that rule is on). Stop it with Ctrl+C.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Missing .env in $(pwd). Create it with: cp .env.example .env  (then fill in the values)" >&2
  exit 1
fi

if lsof -ti tcp:3000 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 3000 is already in use by:" >&2
  lsof -nP -iTCP:3000 -sTCP:LISTEN | tail -n +2 >&2 || true
  echo "Stop that dev server first (Ctrl+C in its terminal), then run this again." >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "==> Docker is not running: starting Docker Desktop (this can take a minute)"
  if ! open -a Docker 2>/dev/null; then
    echo "Could not start Docker automatically. Start Docker, then run this again." >&2
    exit 1
  fi
  for _ in $(seq 1 60); do
    docker info >/dev/null 2>&1 && break
    sleep 2
  done
  if ! docker info >/dev/null 2>&1; then
    echo "Docker did not start within 2 minutes. Open Docker Desktop, wait until it says running, then try again." >&2
    exit 1
  fi
fi

# The generated Prisma client (gitignored) can be left half-written by an interrupted generate; Prisma then
# refuses to write into it ("exists and is not empty but doesn't look like a generated Prisma Client"), and
# so does `npm install` (its postinstall runs the same generate). A healthy folder always has client.ts.
if [ -d src/generated/prisma ] && [ ! -f src/generated/prisma/client.ts ]; then
  echo "==> The generated Prisma client was incomplete: removing it so it is rebuilt"
  rm -rf src/generated/prisma
fi

# package-lock.json newer than the installed tree means someone added or updated a package.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  echo "==> npm packages changed: installing"
  npm install --no-audit --no-fund
fi

echo "==> Docker: Postgres (5435) and Redis (6381)"
npm run db:up --silent
npm run redis:up --silent

# The dev database from docker-compose.yml (dev-only password, bound to localhost).
export DATABASE_URL="postgresql://foundnearby:foundnearby@localhost:5435/foundnearby"
export DIRECT_URL="$DATABASE_URL"
export GBP_PROVIDER="google"

echo "==> Prisma client and database migrations"
# A running process keeps an old generated client, so it is regenerated here, before anything starts.
npx prisma generate >/dev/null
if ! migrate_output=$(npx prisma migrate deploy 2>&1); then
  echo "$migrate_output" >&2
  echo "A migration failed on the dev database. Fix it before starting." >&2
  exit 1
fi
echo "$migrate_output" | grep -E "have been successfully applied|No pending migrations" || true

# The database tests use their own database (foundnearby_test); keep it current too, so
# `npm run test:integration` never fails just because it missed a migration.
TEST_DB="foundnearby_test"
if ! docker exec foundnearby-postgres psql -U foundnearby -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$TEST_DB'" | grep -q 1; then
  docker exec foundnearby-postgres createdb -U foundnearby "$TEST_DB"
fi
TEST_URL="postgresql://foundnearby:foundnearby@localhost:5435/$TEST_DB"
if ! DATABASE_URL="$TEST_URL" DIRECT_URL="$TEST_URL" npx prisma migrate deploy >/dev/null 2>&1; then
  echo "Warning: the test database ($TEST_DB) could not be migrated. The app is fine; database tests may fail." >&2
fi

echo "==> Worker (background) and web app (this terminal)"
npm run worker &
WORKER_PID=$!
trap 'pkill -P "$WORKER_PID" 2>/dev/null || true; kill "$WORKER_PID" 2>/dev/null || true' EXIT INT TERM

echo "==> Open http://localhost:3000   (provider: google, database: foundnearby)"
npm run dev
