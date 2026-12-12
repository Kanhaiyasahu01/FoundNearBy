import { redirect } from "next/navigation";
import { AuditReport } from "@/components/audit/audit-report";
import { PageIntro } from "@/components/app/page-intro";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { getLatestAudit } from "@/server/audit/access";
import { runVisibilityAuditAction } from "@/server/audit/actions";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";

/**
 * /audit entry: if a completed audit exists, show it; otherwise prompt to run
 * the first review-only scan. Always requires a finished onboarding profile.
 */
export async function AuditView() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const business = workspace.business;
  const latest = await getLatestAudit(business.id);

  if (latest?.status === "COMPLETE") {
    return <AuditReport audit={latest} businessName={business.name} />;
  }

  // The audit runs as a background job; show progress and refresh until it lands.
  if (latest?.status === "RUNNING") {
    return (
      <div className="mx-auto w-full max-w-xl">
        <AutoRefresh active maxTicks={20} />
        <PageIntro
          eyebrow="Visibility audit"
          title="Checking your profile…"
          description="This takes a few seconds. Your report appears here as soon as it is ready."
        />
        <div
          role="status"
          className="mt-6 h-40 animate-pulse rounded-3xl bg-paper-deep"
          aria-label="Audit in progress"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageIntro
        eyebrow="Visibility audit"
        title="See where you stand"
        description="We check your FoundNearBy profile, contact options, Google link, and website — without connecting Google. Gaps become clear next steps."
      />

      {latest?.status === "FAILED" ? (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          The last audit failed. {latest.summary ?? "Please try again."}
        </p>
      ) : null}

      <ul className="mt-6 flex flex-col gap-2 text-sm text-brand-muted">
        <li className="rounded-2xl border border-line bg-card px-4 py-3">
          Profile completeness — name, services, description, address
        </li>
        <li className="rounded-2xl border border-line bg-card px-4 py-3">
          Conversion — phone, WhatsApp, website
        </li>
        <li className="rounded-2xl border border-line bg-card px-4 py-3">
          Google link on file (live Google profile audit comes after Connect)
        </li>
        <li className="rounded-2xl border border-line bg-card px-4 py-3">
          Website reachability when you have a URL
        </li>
      </ul>

      <form action={runVisibilityAuditAction} className="mt-6">
        <SubmitButton pendingLabel="Running audit…" className={primaryButtonClass}>
          Run free audit
        </SubmitButton>
      </form>
      <p className="mt-3 text-center text-xs text-brand-muted">
        Takes a few seconds. Nothing is changed on Google.
      </p>
    </div>
  );
}
