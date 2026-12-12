import Link from "next/link";
import { SparklesIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { DraftStatus } from "@/components/posts/draft-status";
import { PostButtonFields } from "@/components/posts/post-button-fields";
import { PostImagePicker } from "@/components/posts/post-image-picker";
import { PostPhoto } from "@/components/posts/post-photo";
import { PostTopicFields } from "@/components/posts/post-topic-fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { canUploadImages, listRecentPostImages } from "@/server/images/upload";
import { listOwnGooglePhotos } from "@/server/media/own-photos";
import { isLlmConfigured } from "@/server/llm/config";
import {
  createLocalPostDraftAction,
  draftPostsWithAiAction,
} from "@/server/posts/actions";
import { listListingPosts } from "@/server/posts/list-listing";
import {
  loadDraftedPostTexts,
  loadPostDraftProgress,
} from "@/server/posts/draft-status";
import { parseDraftBatch } from "@/server/posts/draft-status-model";
import { LOCAL_POST_SUMMARY_MAX } from "@/server/posts/payload";
import { POST_SERIES_MAX } from "@/server/posts/recurrence";
import { POST_TOPIC_LABEL } from "@/server/posts/topic";

type PostsViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Mobile post composer + recent listing posts. Capability-gated.
 */
export async function PostsView({ searchParams }: PostsViewProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const caps = getGbpProvider()?.capabilities();
  if (caps?.posts !== "supported") {
    redirect("/automation");
  }

  const params = searchParams ? await searchParams : {};
  const error =
    typeof params.error === "string" ? params.error.slice(0, 200) : undefined;

  const batch = parseDraftBatch(params.batch);
  const aiAvailable = isLlmConfigured();

  const photosSupported = caps.postMedia === "supported";

  const [listingPosts, draftProgress, recentImages, googlePhotos] = await Promise.all([
    listListingPosts(workspace.business.id, workspace.organizationId),
    batch ? loadPostDraftProgress(workspace.business.id, batch) : null,
    // Only needed when the backend can attach a photo to a post.
    photosSupported ? listRecentPostImages(workspace.business.id) : [],
    // The owner's own photos already on Google, to pick from instead of uploading.
    photosSupported ? listOwnGooglePhotos(workspace.business.id, workspace.organizationId) : [],
  ]);
  // Photos of the listing's recent posts, to reuse (each once, newest first).
  const postPhotos = [
    ...new Map(
      listingPosts
        .filter((post) => post.imageUrl?.startsWith("https://"))
        .map((post) => [post.imageUrl as string, { id: post.name, url: post.imageUrl as string, thumb: post.imageUrl as string, label: "Recent post" }] as const)
    ).values(),
  ].slice(0, 8);
  // Show a single finished draft in the box (it is also waiting in Actions).
  // A multi-post series lives on the calendar, so it is not squeezed in here.
  const drafted =
    batch && draftProgress?.phase === "done"
      ? await loadDraftedPostTexts(workspace.business.id, batch)
      : [];
  const draftedText = drafted.length === 1 ? drafted[0] : null;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Posts"
        title="Draft a Google post"
        description="Write a short update. Optional schedule after you approve — we never claim it is live without a read-back."
      />

      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      {draftProgress && batch ? (
        <DraftStatus
          initial={draftProgress}
          batch={batch}
          reviewHref="/actions"
        />
      ) : null}

      <form
        action={createLocalPostDraftAction}
        className="mt-6 flex flex-col gap-4 rounded-3xl border border-line bg-card p-5"
      >
        {/*
          Enter inside a field submits the form's FIRST submit button. The AI
          button sits above the fields, so this invisible one comes first and
          keeps Enter on the manual "Save draft" path.
        */}
        <button type="submit" tabIndex={-1} aria-hidden className="sr-only" />
        {aiAvailable ? (
          <SubmitButton
            pendingLabel="Queuing…"
            formAction={draftPostsWithAiAction}
            formNoValidate
            className="inline-flex h-11 w-fit items-center justify-center gap-2 rounded-full border border-line bg-card px-5 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
          >
            <SparklesIcon className="size-4" />
            Write with AI
          </SubmitButton>
        ) : null}
        <Field
          label="Post text"
          htmlFor="summary"
          hint={
            draftedText
              ? "The AI draft is already in Actions for approval. Saving here makes another copy."
              : `Up to ${LOCAL_POST_SUMMARY_MAX} characters. No promo codes or hashtags.`
          }
        >
          <textarea
            // A new key remounts the box so the finished AI draft replaces
            // whatever idea was typed (an edited textarea ignores defaultValue).
            key={draftedText ? batch : "manual"}
            id="summary"
            name="summary"
            defaultValue={draftedText ?? undefined}
            required
            rows={6}
            maxLength={LOCAL_POST_SUMMARY_MAX}
            className={`${inputClass} h-auto py-3`}
            placeholder={
              aiAvailable
                ? "Write a post, or type an idea for AI…"
                : "Share an update your customers would want to see…"
            }
          />
        </Field>
        {photosSupported ? (
          <PostImagePicker canUpload={canUploadImages()} recent={recentImages} googlePhotos={googlePhotos.map((p) => ({ ...p, mediaName: p.id }))} postPhotos={postPhotos} />
        ) : null}
        <PostTopicFields />
        <PostButtonFields
          defaultType={null}
          defaultUrl={null}
          hasPhone={Boolean(workspace.business.location?.phone)}
        />
        <Field
          label="Optional schedule"
          htmlFor="scheduledFor"
          hint="Leave empty to send right after you approve. Time is on this device."
        >
          <input
            id="scheduledFor"
            name="scheduledFor"
            type="datetime-local"
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Repeat"
            htmlFor="repeat"
            optional
            hint="Needs a start date above."
          >
            <select
              id="repeat"
              name="repeat"
              defaultValue="none"
              className={inputClass}
            >
              <option value="none">Don&apos;t repeat</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
          <Field
            label="Posts"
            htmlFor="occurrences"
            optional
            hint={`Up to ${POST_SERIES_MAX}.`}
          >
            <input
              id="occurrences"
              name="occurrences"
              type="number"
              inputMode="numeric"
              min={2}
              max={POST_SERIES_MAX}
              defaultValue={4}
              className={inputClass}
            />
          </Field>
        </div>
        <p className="text-xs text-brand-muted">
          A repeat creates one draft per date. You approve each (or all at once
          in the{" "}
          <Link
            href="/tools/calendar"
            className="font-semibold text-ink underline"
          >
            calendar
          </Link>
          ); nothing posts without approval.
        </p>
        <SubmitButton
          pendingLabel="Saving draft…"
          className={`${primaryButtonClass} mt-2 w-full`}
        >
          Save draft for approval
        </SubmitButton>
      </form>

      <p className="mt-6 text-center text-xs text-brand-muted">
        Drafts land in{" "}
        <Link href="/actions" className="font-semibold text-ink underline">
          Actions
        </Link>{" "}
        until you approve.
      </p>

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold text-ink">
          On your Google profile
        </h2>
        {listingPosts.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
            No posts on your Google profile yet. Draft one above.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {listingPosts.map((post) => (
              <li
                key={post.name}
                className="rounded-2xl border border-line bg-card px-4 py-3"
              >
                <div className="flex items-start gap-3">
                  {post.imageUrl ? (
                    <PostPhoto url={post.imageUrl} variant="thumb" />
                  ) : null}
                  <p className="min-w-0 flex-1 text-sm font-semibold text-ink whitespace-pre-wrap">
                    {post.summary}
                  </p>
                </div>
                <p className="mt-1 text-xs text-brand-muted">
                  {post.topic !== "STANDARD"
                    ? `${POST_TOPIC_LABEL[post.topic]} · `
                    : ""}
                  {post.state ?? "Posted"}
                  {post.createTime
                    ? ` · ${new Date(post.createTime).toLocaleString()}`
                    : ""}
                  {post.isTestData ? " · Test data" : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
