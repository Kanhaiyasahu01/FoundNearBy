import { CheckIcon, ExternalLinkIcon, SparklesIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { PendingNote } from "@/components/sites/pending-note";
import { CopyLinkButton } from "@/components/ui/copy-link-button";
import { SubmitButton } from "@/components/ui/submit-button";
import { getWorkspace } from "@/server/business/access";
import { reviewRequestAppOrigin } from "@/server/reputation/url-helpers";
import { changeTemplateAction, generateSiteAction, publishSiteAction, saveSiteWordsAction } from "@/server/sites/actions";
import { TEMPLATE_IDS, TEMPLATES, type TemplateId } from "@/server/sites/model";
import { loadSiteOfBusiness } from "@/server/sites/store";

const field = "w-full rounded-xl border border-input bg-card px-3 py-2.5 text-sm text-ink";
const primary = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground";
const quiet = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-line bg-card px-5 text-sm font-semibold text-ink";

/** The template cards: each one is a button that applies that look. */
function TemplateChoices({ current }: { current: TemplateId | null }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {TEMPLATE_IDS.map((id) => (
        <button key={id} type="submit" name="template" value={id} aria-pressed={current === id} className="rounded-3xl border border-line bg-card p-2 text-left transition active:scale-[0.98] aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary">
          <span className="flex h-24 items-start justify-end rounded-2xl p-2" style={{ backgroundImage: TEMPLATES[id].swatch }}>
            {current === id ? (
              <span className="grid size-6 place-items-center rounded-full bg-white text-black">
                <CheckIcon className="size-4" aria-hidden />
              </span>
            ) : null}
          </span>
          <span className="mt-2 block px-1 text-sm font-semibold text-ink">{TEMPLATES[id].name}</span>
          <span className="block px-1 pb-1 text-xs text-brand-muted">{TEMPLATES[id].goodFor}</span>
        </button>
      ))}
    </div>
  );
}

/** Pick a template, let AI write the words, check it, publish. */
export async function SiteStudio({ error, saved }: { error: boolean; saved: boolean }) {
  const workspace = await getWorkspace();
  const business = workspace?.business;
  if (!business) redirect("/onboarding");
  const site = await loadSiteOfBusiness(business.id);
  const url = site ? `${reviewRequestAppOrigin()}/s/${site.slug}` : "";

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        eyebrow="Website"
        title="Your website"
        description={site ? "Change the look or the words, then publish." : "Pick a look. AI writes the words from your business details; you check them before anyone sees it."}
      />

      {!site ? (
        <form action={generateSiteAction} className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-ink">Tap a template to make your website</h2>
          <TemplateChoices current={null} />
          <PendingNote label="Writing your website…" />
          <p className="text-xs text-brand-muted">Writing the words can take up to 30 seconds.</p>
        </form>
      ) : (
        <>
          <form action={changeTemplateAction} className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-ink">Template</h2>
            <TemplateChoices current={site.template} />
            <PendingNote label="Changing the look…" />
          </form>

          <section className="flex flex-col items-center gap-3" aria-label="Preview">
            <iframe
              key={`${site.template}-${site.updatedAt.getTime()}`}
              src={`/s/${site.slug}`}
              title="Website preview"
              className="h-[34rem] w-full max-w-sm rounded-[2rem] border-8 border-ink/80 bg-white"
            />
            <a href={`/s/${site.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent-ink">
              Open full page <ExternalLinkIcon className="size-4" aria-hidden />
            </a>
          </section>

          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="text-base font-semibold text-ink">{site.published ? "Your website is live" : "Not published yet"}</h2>
            <p className="mt-1 text-sm break-all text-brand-muted">{site.published ? url : "Only you can see the preview."}</p>
            <form action={publishSiteAction} className="mt-3">
              <input type="hidden" name="publish" value={site.published ? "false" : "true"} />
              <SubmitButton pendingLabel="Saving…" className={site.published ? quiet : primary}>
                {site.published ? "Take it offline" : "Publish website"}
              </SubmitButton>
            </form>
            {site.published ? (
              <div className="mt-2">
                <CopyLinkButton url={url} label="website link" />
              </div>
            ) : null}
          </section>

          <form action={saveSiteWordsAction} className="flex flex-col gap-3 rounded-3xl border border-line bg-card p-4">
            <h2 className="text-base font-semibold text-ink">Words {site.byAi ? <span className="text-xs font-medium text-brand-muted">written by AI, please check</span> : null}</h2>
            {error ? <p role="alert" className="text-sm text-destructive">Fill in the headline, the line under it and About, within the length limits.</p> : null}
            {saved ? <p role="status" className="text-sm font-semibold text-accent-ink">Saved.</p> : null}
            <label className="flex flex-col gap-1 text-xs font-semibold text-brand-muted">
              Headline
              <input name="headline" defaultValue={site.content.headline} maxLength={70} required className={field} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-brand-muted">
              Line under the headline
              <textarea name="subheadline" defaultValue={site.content.subheadline} maxLength={180} required rows={2} className={field} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-brand-muted">
              About
              <textarea name="about" defaultValue={site.content.about} maxLength={600} required rows={4} className={field} />
            </label>
            {site.content.services.map((service) => (
              <label key={service.name} className="flex flex-col gap-1 text-xs font-semibold text-brand-muted">
                {service.name}
                <input type="hidden" name="serviceName" value={service.name} />
                <textarea name="serviceDescription" defaultValue={service.description} maxLength={200} rows={2} className={field} />
              </label>
            ))}
            <label className="flex items-start gap-3 text-sm text-ink">
              <input type="checkbox" name="showReviews" defaultChecked={site.showReviews} className="mt-1 size-4" />
              <span>Show up to three 4 and 5 star reviews, without names. For a clinic or law firm, tick only if those customers agreed.</span>
            </label>
            <SubmitButton pendingLabel="Saving…" className={primary}>
              Save words
            </SubmitButton>
          </form>

          <form action={generateSiteAction}>
            <input type="hidden" name="template" value={site.template} />
            <SubmitButton pendingLabel="Writing…" className={quiet}>
              <SparklesIcon className="size-4" aria-hidden /> Write the words again with AI
            </SubmitButton>
          </form>
        </>
      )}
    </div>
  );
}
