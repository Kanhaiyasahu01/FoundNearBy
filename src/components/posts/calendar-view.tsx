import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionStatusBadge } from "@/components/actions/status-badge";
import { PageIntro } from "@/components/app/page-intro";
import { VerifyListingBanner } from "@/components/business/verify-listing-banner";
import { DraftStatus } from "@/components/posts/draft-status";
import { LocalTime } from "@/components/posts/local-time";
import { PostPhoto } from "@/components/posts/post-photo";
import { TopicBadge } from "@/components/posts/topic-badge";
import { primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { approvePostSeriesAction } from "@/server/actions/actions";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { loadListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import { loadPostCalendar } from "@/server/posts/calendar";
import { loadPostDraftProgress } from "@/server/posts/draft-status";
import { parseDraftBatch } from "@/server/posts/draft-status-model";
import type { CalendarPost } from "@/server/posts/calendar-model";

type CalendarViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/** One post row: when, what, and its honest status. */
function PostRow({ post }: { post: CalendarPost }) {
  return (
    <li>
      <Link
        href={`/actions/${post.id}`}
        className="flex min-h-14 flex-col gap-1.5 rounded-2xl border border-line bg-card px-4 py-3 transition active:bg-paper-deep"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-brand-muted">
            {post.scheduledFor ? (
              <LocalTime iso={post.scheduledFor} />
            ) : (
              "Sends right after approval"
            )}
            {post.seriesIndex && post.seriesTotal
              ? ` · ${post.seriesIndex} of ${post.seriesTotal}`
              : ""}
          </p>
          <span className="flex items-center gap-1.5">
            {post.topic !== "STANDARD" ? (
              <TopicBadge topic={post.topic} />
            ) : null}
            <ActionStatusBadge status={post.status} />
          </span>
        </div>
        <div className="flex items-start gap-3">
          {post.imageUrl ? <PostPhoto url={post.imageUrl} variant="thumb" /> : null}
          <p className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold whitespace-pre-wrap text-ink">
            {post.summary}
          </p>
        </div>
        {post.status === "FAILED" && post.lastError ? (
          <p className="text-xs text-red-700 dark:text-red-300">{post.lastError}</p>
        ) : null}
      </Link>
    </li>
  );
}

/**
 * Content calendar: upcoming scheduled posts (soonest first), series waiting
 * for approval, and recent history. Capability-gated like the composer.
 */
export async function CalendarView({ searchParams }: CalendarViewProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  if (getGbpProvider()?.capabilities().posts !== "supported") {
    redirect("/automation");
  }

  const params = searchParams ? await searchParams : {};
  const created = Number(params.created);
  const approved = Number(params.approved);
  const batch = parseDraftBatch(params.batch);
  const rawError = params.error;
  const error = (Array.isArray(rawError) ? rawError[0] : rawError)?.slice(0, 200);

  const [calendar, draftProgress, listingGate] = await Promise.all([
    loadPostCalendar(workspace.business.id),
    batch ? loadPostDraftProgress(workspace.business.id, batch) : null,
    loadListingVerificationGate(workspace.business.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Posts"
        title="Content calendar"
        description="Scheduled Google posts. Each one needs your approval, and shows Confirmed only after we read it back."
      />

      {listingGate.blocked ? (
        <div className="mt-5">
          <VerifyListingBanner gate={listingGate} />
        </div>
      ) : null}
      {error && !listingGate.blocked ? (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      {Number.isFinite(created) && created > 0 ? (
        <p
          role="status"
          className="mt-5 rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          {created} posts drafted. Approve them below to schedule.
        </p>
      ) : null}
      {draftProgress && batch ? (
        <DraftStatus
          initial={draftProgress}
          batch={batch}
          reviewHref="/tools/calendar"
        />
      ) : null}
      {Number.isFinite(approved) && approved > 0 ? (
        <p
          role="status"
          className="mt-5 rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          {approved} posts approved and queued.
        </p>
      ) : null}

      {!listingGate.blocked
        ? calendar.seriesToApprove.map((series) => (
            <form
              key={series.seriesId}
              action={approvePostSeriesAction}
              className="mt-5 flex flex-col gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/30"
            >
              <input type="hidden" name="seriesId" value={series.seriesId} />
              <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                {series.waiting} of {series.total} posts in a series wait for you
              </p>
              <SubmitButton
                pendingLabel="Approving…"
                className={`${primaryButtonClass} w-full`}
              >
                Approve all {series.waiting}
              </SubmitButton>
            </form>
          ))
        : null}

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold text-ink">
          Upcoming
        </h2>
        {calendar.upcoming.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
            Nothing scheduled.{" "}
            <Link href="/tools/posts" className="font-semibold text-ink underline">
              Plan a post
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {calendar.upcoming.map((post) => (
              <PostRow key={post.id} post={post} />
            ))}
          </ul>
        )}
      </section>

      {calendar.history.length > 0 ? (
        <section className="mt-8">
          <h2 className="font-display text-lg font-semibold text-ink">
            History
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {calendar.history.slice(0, 20).map((post) => (
              <PostRow key={post.id} post={post} />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-8">
        <Link
          href="/tools/posts"
          className={`${primaryButtonClass} w-full`}
        >
          Plan a post
        </Link>
      </div>
    </div>
  );
}
