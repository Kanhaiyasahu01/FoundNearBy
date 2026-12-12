import { MessageSquareTextIcon } from "lucide-react";
import Link from "next/link";
import { loadReviewSnapshot } from "@/server/optimization/startup-insights";
import type { Stars } from "@/server/optimization/startup-insights-model";

const STARS: readonly Stars[] = [5, 4, 3, 2, 1];

function Shell({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <section aria-label="Your reviews" className="min-w-0 max-w-full rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-ink">Your reviews</h2>
          {note ? <p className="text-xs text-brand-muted">{note}</p> : null}
        </div>
        <MessageSquareTextIcon className="size-5 shrink-0 text-brand-muted" aria-hidden />
      </div>
      {children}
    </section>
  );
}

/** Same footprint as the loaded card so Suspense does not shift Home. */
export function ReviewSnapshotSkeleton() {
  return <div aria-hidden className="min-h-40 animate-pulse rounded-3xl border border-line bg-paper-deep/60" />;
}

type ReviewSnapshotCardProps = {
  businessId: string;
  /** The listing is linked to Google. Without it there are no reviews to read, so nothing is shown. */
  connected: boolean;
  /** Google features are paused (the listing is not verified): the review check is skipped, so 0 means "not read". */
  locked: boolean;
};

/**
 * Where the reviews stand: rating, how many gave each star, replies waiting, and the oldest unanswered
 * review. Read from the stored reviews only. Reviews with no reply on Google and drafts waiting for the
 * owner's OK are shown apart because they are different. Calm states for not verified, not read yet, and none.
 */
export async function ReviewSnapshotCard({ businessId, connected, locked }: ReviewSnapshotCardProps) {
  if (!connected) return null;

  if (locked) {
    return (
      <Shell>
        <p className="mt-3 text-sm text-brand-muted">Your reviews show up here once your Google profile is verified.</p>
      </Shell>
    );
  }

  const { snapshot, draftsWaiting, synced, hasTestData } = await loadReviewSnapshot(businessId);

  if (snapshot.total === 0) {
    return (
      <Shell>
        <p className="mt-3 text-sm text-brand-muted">
          {synced
            ? "No reviews on your Google profile yet. A review link is the quickest way to get the first one."
            : "Reading your reviews from Google. This appears within a minute or so."}
        </p>
        {synced ? (
          <Link href="/tools/reviews" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
            Get a review
          </Link>
        ) : (
          // Not read yet: the Reviews page has the "Check reviews" button, for a machine with no scheduler.
          <Link href="/reviews" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
            Open reviews to check now
          </Link>
        )}
      </Shell>
    );
  }

  const { averageRating, split, withoutReply, oldestWithoutReplyDays, total } = snapshot;
  const widest = Math.max(...STARS.map((star) => split[star]), 1);

  return (
    <Shell note={hasTestData ? "Includes test data, not real Google" : "From your Google reviews"}>
      <div className="mt-3 flex items-start gap-4">
        <div className="shrink-0">
          <p className="font-display text-4xl font-semibold tabular-nums text-ink">
            {averageRating !== null ? averageRating.toFixed(1) : "–"}
          </p>
          <p className="text-xs text-brand-muted">
            {total.toLocaleString("en-IN")} {total === 1 ? "review" : "reviews"}
          </p>
        </div>
        <ul className="min-w-0 flex-1 space-y-1" aria-label="Reviews by star rating">
          {STARS.map((star) => (
            <li key={star} className="flex items-center gap-2 text-xs text-brand-muted">
              <span className="w-6 shrink-0 tabular-nums text-ink">{star}★</span>
              <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-deep">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${(split[star] / widest) * 100}%` }} />
              </span>
              <span className="w-8 shrink-0 text-right tabular-nums">{split[star]}</span>
            </li>
          ))}
        </ul>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-paper-deep/60 px-3 py-3">
          <dt className="text-[11px] font-medium text-brand-muted">No reply on Google</dt>
          <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-ink">{withoutReply.toLocaleString("en-IN")}</dd>
          {oldestWithoutReplyDays !== null ? (
            <p className="mt-0.5 text-[11px] text-brand-muted">
              Oldest waiting {oldestWithoutReplyDays} {oldestWithoutReplyDays === 1 ? "day" : "days"}
            </p>
          ) : null}
        </div>
        <div className="rounded-2xl bg-paper-deep/60 px-3 py-3">
          <dt className="text-[11px] font-medium text-brand-muted">Drafts ready for your OK</dt>
          <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-ink">{draftsWaiting.toLocaleString("en-IN")}</dd>
        </div>
      </dl>

      {withoutReply > 0 || draftsWaiting > 0 ? (
        <Link href="/reviews" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
          Open reviews
        </Link>
      ) : null}
    </Shell>
  );
}
