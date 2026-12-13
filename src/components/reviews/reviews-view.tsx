import { ChevronRightIcon, RefreshCwIcon, StarIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { ActionStatusBadge } from "@/components/actions/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { checkReviewsAction } from "@/server/actions/actions";
import { listActions, type ActionView } from "@/server/actions/store";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import {
  formatReviewReplySlaLine,
  loadReviewReplySla,
} from "@/server/reputation/sla";

function reviewLabel(action: ActionView): string {
  const who = action.reviewerDisplayName ?? "a customer";
  return action.starRating ? `${action.starRating}★ · ${who}` : who;
}

/**
 * A leading competitor Reviews tab: review-reply actions + ask-for-reviews + sync.
 */
export async function ReviewsView() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const businessId = workspace.business.id;
  const [actions, sla] = await Promise.all([
    listActions(businessId),
    loadReviewReplySla(businessId),
  ]);
  const reviews = actions.filter((a) => a.kind === "review_reply");
  const waiting = reviews.filter((a) => a.status === "AWAITING_APPROVAL");
  const rest = reviews.filter((a) => a.status !== "AWAITING_APPROVAL");
  const slaLine = formatReviewReplySlaLine(sla);

  return (
    <div className={`mx-auto w-full max-w-2xl fnb-desktop-reviewsGrid`}>
      <div className="fnb-desktop-reviewsHeading">
        <PageIntro
          eyebrow="Reviews"
          title="Reputation"
          description="Draft replies, approve or autopilot, and ask customers for Google reviews."
        />

        {slaLine ? (
          <p className="mt-5 rounded-xl border border-line bg-card px-4 py-3 text-sm font-medium text-ink">
            {slaLine}
          </p>
        ) : null}

      </div>

      <div className="fnb-desktop-reviewsActions">
        {/* The main thing that grows a business: more recent reviews. One clear card, not a thin bar. */}
        <Link
          href="/tools/reviews"
          className="mt-5 flex min-h-20 items-center gap-4 rounded-3xl border border-line bg-card p-4 text-ink shadow-sm transition active:scale-[0.99]"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-paper-deep text-primary">
            <StarIcon className="size-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">Ask customers for reviews</span>
            <span className="mt-0.5 block text-xs text-brand-muted">Send a ready WhatsApp message or share your QR poster</span>
          </span>
          <ChevronRightIcon className="size-5 shrink-0" aria-hidden />
        </Link>

        <form action={checkReviewsAction} className="mt-3">
          <SubmitButton
            pendingLabel="Checking…"
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
          >
            <RefreshCwIcon className="size-4" />
            Check for new reviews
          </SubmitButton>
        </form>

        <Link
          href="/reviews/promo"
          className="mt-3 flex min-h-16 items-center gap-3 rounded-3xl border border-line bg-card px-4 py-3 active:scale-[0.99]"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">Make a poster or video</span>
            <span className="mt-0.5 block text-xs text-brand-muted">Turn a good review into something to share</span>
          </span>
          <ChevronRightIcon className="size-5 shrink-0 text-brand-muted" aria-hidden />
        </Link>

      </div>

      <div className="fnb-desktop-reviewsList">
        {waiting.length > 0 ? (
          <section className="mt-8">
            <h2 className="font-display text-lg font-semibold text-ink">
              Needs reply
            </h2>
            <ul className="mt-3 flex flex-col gap-2.5">
              {waiting.map((action) => (
                <ReviewRow key={action.id} action={action} />
              ))}
            </ul>
          </section>
        ) : null}

        {rest.length > 0 ? (
          <section className="mt-8">
            <h2 className="font-display text-lg font-semibold text-ink">
              Recent
            </h2>
            <ul className="mt-3 flex flex-col gap-2.5">
              {rest.map((action) => (
                <ReviewRow key={action.id} action={action} />
              ))}
            </ul>
          </section>
        ) : null}

        {reviews.length === 0 ? (
          <p className="mt-8 rounded-2xl border border-line bg-card px-4 py-6 text-center text-sm text-brand-muted">
            No review work yet. Tap Check for new reviews after Google is connected, or
            ask a customer for one above.
          </p>
        ) : null}

      </div>

      <p className={`mt-6 text-center text-xs text-brand-muted fnb-desktop-reviewsFooter`}>
        Full workboard also lives under{" "}
        <Link href="/actions" className="font-semibold text-ink underline">
          Actions
        </Link>
        .
      </p>
    </div>
  );
}

function ReviewRow({ action }: { action: ActionView }) {
  return (
    <li>
      <Link
        href={`/actions/${action.id}`}
        className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 transition active:bg-lime/30"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">
            {reviewLabel(action)}
          </span>
          <span className="mt-0.5 block truncate text-xs text-brand-muted">
            {action.value}
          </span>
          <span className="mt-2 flex flex-wrap gap-1.5">
            <ActionStatusBadge status={action.status} />
            {action.language ? (
              <span className="rounded-full bg-paper-deep px-2 py-0.5 text-[10px] font-semibold text-brand-muted">
                {action.language}
              </span>
            ) : null}
            {action.autoApproved ? (
              <span className="rounded-full bg-lime/60 px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
                Autopilot
              </span>
            ) : null}
          </span>
        </span>
        <ChevronRightIcon className="size-5 shrink-0 text-brand-muted" />
      </Link>
    </li>
  );
}
