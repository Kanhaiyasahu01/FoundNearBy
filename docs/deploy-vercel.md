# Deploy on Vercel (free demo setup)

Vercel runs the app, Supabase holds the database, and a free scheduler calls the job route. No worker, no Redis.

1. **Supabase** (supabase.com): new project, region Singapore. Open "Connect" and copy:
   - `DATABASE_URL`: the **Transaction pooler** address (port 6543), with `?pgbouncer=true` at the end.
   - `DIRECT_URL`: the **Session pooler** address (port 5432). The plain direct address needs IPv6, which the build
     may not have.
   Then turn the **Data API off** in the project settings: the app does not use it, and it would otherwise expose the
   tables to anyone holding the project's public key.
2. **Vercel** (vercel.com): Add New, Project, import the GitHub repository. Paste your environment variables, then Deploy.
   The build applies the database migrations itself (`vercel-build`).
3. **App address:** after the first deploy set `AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the address Vercel gave, then
   Redeploy.
4. **cron-job.org:** new job, URL `<app address>/api/jobs/run`, every 15 minutes, header
   `Authorization: Bearer <CRON_SECRET>`.
5. **Check:** start the live demo, approve a reply until it says Confirmed, run one test payment.

## Variables
`DATABASE_URL`, `DIRECT_URL`, `AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `AUTH_SECRET`, `CRON_SECRET`, `DEMO_LOGIN=on`,
`GEMINI_API_KEY`, `PAYMENT_PROVIDER`, the gateway's **test** keys. Optional: OpenRouter and Cloudinary values.
Real Google sign-in and listings need the extra `AUTH_GOOGLE_*` and `GBP_*` values in `.env.example`.

Vercel's free plan is for non-commercial use; move to a paid plan before charging real money.
