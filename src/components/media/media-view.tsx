import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { GooglePhotosGallery } from "@/components/media/google-photos-gallery";
import { PhotoDripForm } from "@/components/media/photo-drip-form";
import { ScheduledPhotos } from "@/components/media/scheduled-photos";
import { canUploadImages } from "@/server/images/upload";
import { listScheduledPhotos } from "@/server/media/scheduled";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { createMediaDraftAction } from "@/server/media/actions";
import { GBP_MEDIA_UPLOAD_CATEGORIES } from "@/server/channels/gbp/types";
import { MEDIA_CATEGORY_LABEL, MEDIA_DESCRIPTION_MAX } from "@/server/media/payload";

type MediaViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Photo draft composer. Capability-gated; always creates an Action for approval.
 */
export async function MediaView({ searchParams }: MediaViewProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const caps = getGbpProvider()?.capabilities();
  if (caps?.media !== "supported") {
    redirect("/automation");
  }

  const params = searchParams ? await searchParams : {};
  const error =
    typeof params.error === "string" ? params.error.slice(0, 200) : undefined;
  const scheduled = Number(typeof params.scheduled === "string" ? params.scheduled : 0) || 0;
  const approved = Number(typeof params.approved === "string" ? params.approved : 0) || 0;
  const photos = await listScheduledPhotos(workspace.business.id);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Photos"
        title="Add photos to Google"
        description="Pick photos from your phone and FoundNearBy sends them to Google a few at a time. You approve them first, and nothing is live until Google shows it."
      />

      {scheduled > 0 ? (
        <p role="status" className="mt-5 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink">
          {scheduled} {scheduled === 1 ? "photo is" : "photos are"} ready. Approve {scheduled === 1 ? "it" : "them"} below to start the drip.
        </p>
      ) : null}
      {approved > 0 ? (
        <p role="status" className="mt-5 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink">
          Approved {approved} {approved === 1 ? "photo" : "photos"}. Each goes to Google at its time.
        </p>
      ) : null}

      <section aria-labelledby="add-photos" className="mt-6 rounded-3xl border border-line bg-card p-5">
        <h2 id="add-photos" className="font-display text-lg font-semibold text-ink">
          Add photos
        </h2>
        <p className="mb-3 mt-0.5 text-xs text-brand-muted">Start with two or three to see it work, then add more.</p>
        <PhotoDripForm canUpload={canUploadImages()} />
      </section>

      <ScheduledPhotos photos={photos} />

      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      <details className="mt-4 rounded-3xl border border-line bg-card p-5">
      <summary className="cursor-pointer text-sm font-semibold text-ink">Have a photo link instead? (one photo, cover or logo)</summary>
      <form
        action={createMediaDraftAction}
        className="mt-4 flex flex-col gap-4"
      >
        <Field
          label="Image URL"
          htmlFor="sourceUrl"
          hint="Must be https and reachable by anyone. Google rejects photos under 250 pixels on the short side or under 10 KB (a cover or profile photo is exempt)."
        >
          <input
            id="sourceUrl"
            name="sourceUrl"
            type="url"
            inputMode="url"
            required
            placeholder="https://…"
            className={inputClass}
            autoComplete="off"
          />
        </Field>
        <Field
          label="Where it goes"
          htmlFor="category"
          hint="A Google profile has only one cover photo and one logo / profile photo."
        >
          <select id="category" name="category" defaultValue="ADDITIONAL" className={inputClass}>
            {GBP_MEDIA_UPLOAD_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {MEDIA_CATEGORY_LABEL[category]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Optional caption"
          htmlFor="description"
          hint={`Up to ${MEDIA_DESCRIPTION_MAX} characters. Google ignores a caption on a cover photo.`}
        >
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={MEDIA_DESCRIPTION_MAX}
            className={`${inputClass} h-auto py-3`}
            placeholder="Storefront, team, or work you want customers to see…"
          />
        </Field>
        <SubmitButton pendingLabel="Creating…" className={primaryButtonClass}>
          Create for approval
        </SubmitButton>
      </form>
      </details>

      <GooglePhotosGallery />

      <p className="mt-4 text-center text-xs text-brand-muted">
        Or open{" "}
        <Link href="/actions" className="font-semibold text-ink underline">
          Actions
        </Link>{" "}
        to review anything waiting.
      </p>
    </div>
  );
}
