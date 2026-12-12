import { CheckCircle2Icon, ChevronRightIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { ActionStatusBadge, TestDataBadge } from "@/components/actions/status-badge";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { SubmitButton } from "@/components/ui/submit-button";
import { checkGoogleAction, checkReviewsAction } from "@/server/actions/actions";
import { GBP_FIELD_LABEL } from "@/server/actions/payload";
import {
  listActions,
  listUnreviewedAgentActivity,
  type ActionView,
} from "@/server/actions/store";
import { isSettled } from "@/server/actions/status";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import {
  formatReviewsSyncPlanLine,
  loadReviewsSyncPlan,
} from "@/server/reputation/planned";
import {
  formatReviewReplySlaLine,
  loadReviewReplySla,
} from "@/server/reputation/sla";

type ActionsViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const BUSY: readonly ActionView["status"][] = ["APPROVED", "RUNNING", "SUBMITTED"];

function rowLabel(action: ActionView): string {
  if (action.kind === "review_reply") {
    const who = action.reviewerDisplayName ?? "a customer";
    return action.starRating ? `Reply · ${action.starRating}★ ${who}` : `Reply · ${who}`;
  }
  return action.field ? GBP_FIELD_LABEL[action.field] : action.title;
}

function ActionRow({ action }: { action: ActionView }) {
  return (
    <li>
      <Link
        href={`/actions/${action.id}`}
        className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 transition active:bg-lime/30 lg:hover:border-ink"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">
            {rowLabel(action)}
          </span>
          <span className="mt-0.5 block truncate text-xs text-brand-muted">
            {action.value}
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            <ActionStatusBadge status={action.status} />
            {action.isTestData ? <TestDataBadge /> : null}
            {action.autoApproved ? (
              <span className="rounded-full bg-lime/60 px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
                Autopilot
              </span>
            ) : null}
            {(action.kind === "review_reply" || action.kind === "local_post") &&
            action.proposedBy === "agent" ? (
              <span className="rounded-full bg-paper-deep px-2 py-0.5 text-[10px] font-semibold text-brand-muted">
                Agent
              </span>
            ) : null}
          </span>
        </span>
        <ChevronRightIcon className="size-5 shrink-0 text-brand-muted" />
      </Link>
    </li>
  );
}

/**
 * Action centre: Agent activity (autopilot sends to review) plus Needs you /
 * In progress / Done. Reads tenant-scoped queries. Nothing here runs on Google.
 */
export async function ActionsView({ searchParams }: ActionsViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");

  const businessId = workspace.business.id;
  const [params, actions, agentActivity, reviewSla, syncPlan] =
    await Promise.all([
      searchParams,
      listActions(businessId),
      listUnreviewedAgentActivity(businessId),
      loadReviewReplySla(businessId),
      loadReviewsSyncPlan(businessId),
    ]);
  const checked = params.checked === "1";
  const reviewsChecked = params.reviews === "1";
  const slaLine = formatReviewReplySlaLine(reviewSla);
  const plannedLine = formatReviewsSyncPlanLine(syncPlan);

  const agentIds = new Set(agentActivity.map((a) => a.id));
  const waiting = actions.filter((a) => a.status === "AWAITING_APPROVAL");
  // Keep autopilot SUBMITTED in Agent activity; still show other busy rows here.
  const inProgress = actions.filter(
    (a) => BUSY.includes(a.status) && !agentIds.has(a.id)
  );
  const needsAttention = actions.filter((a) => a.status === "FAILED");
  const history = actions.filter(
    (a) => isSettled(a.status) && !agentIds.has(a.id)
  );

  return (
    <div className="mx-auto w-full max-w-2xl">
      <AutoRefresh
        active={inProgress.length > 0 || checked || reviewsChecked}
        maxTicks={10}
      />
      <PageIntro
        eyebrow="Work calendar"
        title="Your Google workboard"
        description="Agent activity · Needs you · In progress · Done. Autopilot can send drafts; you still review what it sent."
      />

      {slaLine ? (
        <p
          role="status"
          className="mt-5 rounded-xl border border-line bg-card px-4 py-3 text-sm font-medium text-ink"
        >
          {slaLine}
        </p>
      ) : null}

      {checked ? (
        <p
          role="status"
          className="mt-5 flex items-center gap-2 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          <CheckCircle2Icon className="size-4" />
          Checking your Google profile. New suggestions appear here in a moment.
        </p>
      ) : null}
      {reviewsChecked ? (
        <p
          role="status"
          className="mt-5 flex items-center gap-2 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          <CheckCircle2Icon className="size-4" />
          Checking reviews. Draft replies appear here for your approval.
        </p>
      ) : null}

      {agentActivity.length > 0 ? (
        <section className="mt-6">
          <h2 className="font-display text-lg font-semibold text-ink">
            Agent activity
          </h2>
          <p className="mt-1 text-xs text-brand-muted">
            Autopilot already sent these. Acknowledge, edit, or delete the reply.
          </p>
          <ul className="mt-3 flex flex-col gap-2.5">
            {agentActivity.map((action) => (
              <ActionRow key={action.id} action={action} />
            ))}
          </ul>
        </section>
      ) : null}

      {actions.length === 0 && agentActivity.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-line bg-card px-4 py-6 text-center text-sm text-brand-muted">
          Nothing needs your approval. When your profile differs from your Google
          profile, the changes show up here.
        </p>
      ) : null}

      {waiting.length > 0 || needsAttention.length > 0 ? (
        <section className="mt-6">
          <h2 className="font-display text-lg font-semibold text-ink">Needs you</h2>
          <p className="mt-1 text-xs text-brand-muted">
            Approve, edit, or dismiss before anything is sent.
          </p>
          <ul className="mt-3 flex flex-col gap-2.5">
            {waiting.map((action) => (
              <ActionRow key={action.id} action={action} />
            ))}
            {needsAttention.map((action) => (
              <ActionRow key={action.id} action={action} />
            ))}
          </ul>
        </section>
      ) : null}

      {inProgress.length > 0 ? (
        <section className="mt-6">
          <h2 className="font-display text-lg font-semibold text-ink">In progress</h2>
          <p className="mt-1 text-xs text-brand-muted">
            Sending or confirming on your Google profile.
          </p>
          <ul className="mt-3 flex flex-col gap-2.5">
            {inProgress.map((action) => (
              <ActionRow key={action.id} action={action} />
            ))}
          </ul>
        </section>
      ) : null}

      {history.length > 0 ? (
        <section className="mt-6">
          <h2 className="font-display text-lg font-semibold text-ink">Done</h2>
          <p className="mt-1 text-xs text-brand-muted">
            Confirmed, dismissed, or settled.
          </p>
          <ul className="mt-3 flex flex-col gap-2.5">
            {history.map((action) => (
              <ActionRow key={action.id} action={action} />
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="font-display text-lg font-semibold text-ink">Planned</h2>
        <p className="mt-3 rounded-2xl border border-dashed border-line bg-card px-4 py-5 text-sm text-brand-muted">
          {plannedLine} Share a review-request link from Tools → Ask for
          reviews. This is FoundNearBy’s check cadence, not a Google delivery
          promise.
        </p>
      </section>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <form action={checkGoogleAction}>
          <SubmitButton
            pendingLabel="Checking…"
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60 sm:w-auto"
          >
            <RefreshCwIcon className="size-4" />
            Check my Google profile
          </SubmitButton>
        </form>
        <form action={checkReviewsAction}>
          <SubmitButton
            pendingLabel="Checking reviews…"
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60 sm:w-auto"
          >
            <RefreshCwIcon className="size-4" />
            Check reviews
          </SubmitButton>
        </form>
      </div>
      <p className="mt-3 text-xs text-brand-muted">
        Read-only checks. Agents draft replies; autopilot may send when enabled.
        Connect Google from Account to enable this.
      </p>
    </div>
  );
}
