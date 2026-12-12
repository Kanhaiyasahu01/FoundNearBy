import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { guardrailPackFor } from "@/server/guardrails";
import { createPromoAction } from "@/server/promo/actions";
import { listPromoReviews } from "@/server/promo/store";

type PromoListViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Pick a happy review to turn into a poster and a video. */
export async function PromoListView({ searchParams }: PromoListViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  const [reviews, params] = await Promise.all([listPromoReviews(workspace.business.id), searchParams]);
  const needsConsent = guardrailPackFor(workspace.business.category) !== "general";

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Reviews"
        title="Posters and videos"
        description="Turn a good review into something to share on WhatsApp and Instagram."
      />
      {params.error === "consent" ? (
        <p role="alert" className="mt-5 rounded-2xl border border-line px-4 py-3 text-sm text-red-700 dark:text-red-300">
          Tick the permission box first.
        </p>
      ) : null}
      {reviews.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-line bg-card px-4 py-6 text-center text-sm text-brand-muted">
          No 4 or 5 star reviews with text yet.
        </p>
      ) : null}
      <ul className="mt-6 flex flex-col gap-3">
        {reviews.map((review) => (
          <li key={review.id} className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm font-semibold text-ink">
              {review.starRating}★ · {review.reviewerName ?? "A customer"}
            </p>
            <p className="mt-1 text-sm text-brand-muted">{review.comment}</p>
            <form action={createPromoAction} className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="reviewId" value={review.id} />
              {needsConsent ? (
                <label className="flex items-start gap-2 text-xs text-brand-muted">
                  <input type="checkbox" name="consent" className="mt-0.5" />
                  This customer agreed to their words being used in promotion. Health and legal businesses may also
                  face professional advertising rules.
                </label>
              ) : null}
              <SubmitButton
                pendingLabel="Writing…"
                className="inline-flex h-11 items-center justify-center rounded-xl bg-brand px-6 text-sm font-semibold text-white disabled:opacity-60"
              >
                Make poster and video
              </SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
