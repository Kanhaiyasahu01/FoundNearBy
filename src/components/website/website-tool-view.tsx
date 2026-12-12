import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionStatusBadge } from "@/components/actions/status-badge";
import { PageIntro } from "@/components/app/page-intro";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { generateWebsiteLikeOwnerAction, runWebsiteTestBuildAction } from "@/server/website/actions";
import { loadBusinessContext } from "@/server/website/context";
import { buildBuilderPrompt } from "@/server/website/context-model";
import { WEBSITE_INSTRUCTIONS_MAX } from "@/server/website/payload";
import { getWebsiteBuilder } from "@/server/website/provider/factory";
import { canUseWebsiteTool } from "@/server/website/tool-policy";

const secondaryButtonClass =
  "inline-flex h-12 w-full items-center justify-center rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";

const RECENT_RUNS = 8;

type WebsiteToolViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function formatWhen(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/**
 * The website test tool (Tools). Runs a website build on demand so it can be tested again and again, shows the
 * state of the business's site and the last runs, and shows exactly what the builder would receive. Production
 * suggests the website by itself, so the tool is Not found there; the server actions refuse too.
 */
export async function WebsiteToolView({ searchParams }: WebsiteToolViewProps) {
  if (!canUseWebsiteTool()) notFound();
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  const business = workspace.business;

  const params = await searchParams;
  const rawError = params.error;
  const error = (Array.isArray(rawError) ? rawError[0] : rawError)?.slice(0, 200);

  const [site, runs, context] = await Promise.all([
    prisma.websiteSite.findUnique({
      where: { businessId: business.id },
      select: { status: true, liveUrl: true, lastError: true, lastDeployedAt: true },
    }),
    prisma.action.findMany({
      where: { businessId: business.id, type: "WEBSITE_GENERATE" },
      orderBy: { createdAt: "desc" },
      take: RECENT_RUNS,
      select: { id: true, status: true, createdAt: true, lastError: true, payload: true },
    }),
    loadBusinessContext(business.id),
  ]);
  const connected = getWebsiteBuilder() !== null;
  const prompt = context ? buildBuilderPrompt({ context, mode: "autonomous", language: "en" }) : null;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link
        href="/tools"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink"
      >
        <ArrowLeftIcon className="size-4" />
        Tools
      </Link>

      <PageIntro
        eyebrow="Test tool"
        title="Website builder"
        description="Build a website for this business now, as often as you like. Only on test setups: in production FoundNearBy suggests the website by itself."
      />

      {error ? (
        <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <p role="status" className="mt-5 rounded-xl bg-paper-deep px-4 py-3 text-sm font-medium text-ink">
        {connected
          ? "A website builder is connected."
          : "The website builder is not connected yet, so a run stops with that message and builds nothing. Everything before that point is real: the request, the approval, the job, and the business details shown below."}
      </p>

      <section className="mt-6 rounded-3xl border border-line bg-card p-5">
        <h2 className="font-display text-lg font-semibold text-ink">Run a build</h2>
        <p className="mt-1 text-sm text-brand-muted">
          Each test run is its own request, so you can run it again straight away. It needs no Google connection.
        </p>
        <form action={runWebsiteTestBuildAction} className="mt-4 flex flex-col gap-3">
          <Field label="Note for the builder (optional)" htmlFor="instructions" hint="For example: show our menu.">
            <textarea id="instructions" name="instructions" rows={3} maxLength={WEBSITE_INSTRUCTIONS_MAX} className={`${inputClass} h-auto py-3`} />
          </Field>
          <SubmitButton pendingLabel="Starting…" className={primaryButtonClass}>
            Run a test build
          </SubmitButton>
          <SubmitButton pendingLabel="Starting…" className={secondaryButtonClass} formAction={generateWebsiteLikeOwnerAction}>
            Generate like the owner would (one site per business)
          </SubmitButton>
        </form>
      </section>

      <section className="mt-6 rounded-3xl border border-line bg-card p-5">
        <h2 className="font-display text-lg font-semibold text-ink">This business&apos;s site</h2>
        {site ? (
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-brand-muted">State</dt><dd className="font-semibold text-ink">{site.status.replace("_", " ").toLowerCase()}</dd></div>
            {site.liveUrl ? <div className="flex justify-between gap-3"><dt className="text-brand-muted">Address</dt><dd className="break-all text-ink">{site.liveUrl}</dd></div> : null}
            {site.lastDeployedAt ? <div className="flex justify-between gap-3"><dt className="text-brand-muted">Last live</dt><dd className="text-ink">{formatWhen(site.lastDeployedAt)}</dd></div> : null}
            {site.lastError ? <p className="rounded-xl bg-paper-deep px-3 py-2 text-ink">{site.lastError}</p> : null}
          </dl>
        ) : (
          <p className="mt-2 text-sm text-brand-muted">No site yet. The first run creates the record.</p>
        )}
      </section>

      <section className="mt-6 rounded-3xl border border-line bg-card p-5">
        <h2 className="font-display text-lg font-semibold text-ink">Latest runs</h2>
        {runs.length === 0 ? (
          <p className="mt-2 text-sm text-brand-muted">Nothing yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {runs.map((run) => (
              <li key={run.id}>
                <Link href={`/actions/${run.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">{formatWhen(run.createdAt)}</span>
                    <span className="block truncate text-xs text-brand-muted">
                      {(run.payload as { source?: string } | null)?.source ?? "run"}
                      {run.lastError ? ` · ${run.lastError}` : ""}
                    </span>
                  </span>
                  <ActionStatusBadge status={run.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-3xl border border-line bg-card p-5">
        <h2 className="font-display text-lg font-semibold text-ink">What the builder would receive</h2>
        <p className="mt-1 text-sm text-brand-muted">
          Read fresh from this business when a build runs. No Google reviews, no tokens, no owner email.
        </p>
        {prompt ? (
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-ink">Show the request</summary>
            <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-paper-deep p-3 text-xs text-ink">{prompt}</pre>
          </details>
        ) : (
          <p className="mt-2 text-sm text-brand-muted">The business details could not be read.</p>
        )}
      </section>
    </div>
  );
}
