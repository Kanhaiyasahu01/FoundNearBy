import { GlobeIcon } from "lucide-react";
import { inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { prisma } from "@/lib/prisma";
import { saveWebsiteSuggestionsAction } from "@/server/website/actions";
import { WEBSITE_DELAY_OPTIONS, parseWebsiteSuggestions } from "@/server/website/settings-model";

/** Same footprint so Suspense does not shift the Automation page. */
export function WebsiteSuggestionsCardSkeleton() {
  return <div className="mt-4 h-56 animate-pulse rounded-3xl bg-paper-deep" />;
}

/**
 * Website suggestions: when the business has no website, FoundNearBy offers to build one a few days after
 * onboarding, once the Google profile work has settled. The offer waits for the owner's approval; nothing is
 * built or published without it. One indexed read.
 */
export async function WebsiteSuggestionsCard({ businessId }: { businessId: string }) {
  const [business, site] = await Promise.all([
    prisma.business.findUnique({ where: { id: businessId }, select: { websiteSuggestions: true, website: true } }),
    prisma.websiteSite.findUnique({ where: { businessId }, select: { status: true } }),
  ]);
  const config = parseWebsiteSuggestions(business?.websiteSuggestions);
  const hasSite = site?.status === "LIVE" || site?.status === "BUILDING";

  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <GlobeIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Website suggestions</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            If you have no website, FoundNearBy offers to build a simple one from your business details. It waits for your approval; nothing is
            published without it.
          </p>
        </div>
      </div>

      {hasSite ? (
        <p className="mt-4 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
          {site?.status === "LIVE" ? "Your website is live, so there is nothing to suggest." : "Your website is being built."}
        </p>
      ) : business?.website ? (
        <p className="mt-4 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
          You already have a website, so nothing is suggested.
        </p>
      ) : null}

      <form action={saveWebsiteSuggestionsAction} className="mt-4 flex flex-col gap-3">
        <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border border-line px-4 py-3 active:bg-lime/20">
          <input type="checkbox" name="enabled" defaultChecked={config.enabled} className="mt-0.5 size-5 shrink-0 rounded border-line accent-ink" />
          <span>
            <span className="block text-sm font-semibold text-ink">Suggest a website when I have none</span>
            <span className="mt-0.5 block text-xs text-brand-muted">Shows up in Ready for your OK.</span>
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-brand-muted">Wait after setup</span>
          <select name="delayDays" defaultValue={String(config.delayDays)} className={inputClass}>
            {WEBSITE_DELAY_OPTIONS.map((days) => (
              <option key={days} value={days}>
                {days} days
              </option>
            ))}
          </select>
        </label>
        <SubmitButton pendingLabel="Saving…" className={`${primaryButtonClass} w-full`}>
          Save website suggestions
        </SubmitButton>
      </form>
    </section>
  );
}
