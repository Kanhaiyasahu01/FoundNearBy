import "dotenv/config";
import { defineConfig, env } from "prisma/config";

/**
 * Prisma CLI (migrate, introspect, studio) uses DIRECT_URL.
 * App runtime queries use DATABASE_URL via the Prisma client adapter.
 *
 * Supabase:
 *   DATABASE_URL = Transaction pooler (port 6543, ?pgbouncer=true)
 *   DIRECT_URL   = Direct connection (port 5432)
 *
 * Local / RDS / Neon: point both at Postgres; DIRECT_URL can equal DATABASE_URL
 * when you are not using a pooler.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DIRECT_URL"),
  },
});
