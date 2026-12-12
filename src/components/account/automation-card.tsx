import { BotIcon, LockIcon } from "lucide-react";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";

/** Same footprint so Suspense does not shift Account. */
export function AutomationCardSkeleton() {
  return <div className="h-48 animate-pulse rounded-3xl bg-paper-deep" />;
}

/**
 * What automation will and will not do on its own (ADR 0027, ADR 0029). There is
 * no switch here any more: review replies are set per star on the Automation
 * page, and everything that changes your listing always asks first.
 */
export async function AutomationCard() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) return null;

  return (
    <section className="rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <BotIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Automation</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            AI agents draft; you stay in charge. Only review replies can send on
            their own, and you choose how for each star rating below. Anything
            that changes your Google profile always waits for your approval.
          </p>
        </div>
      </div>

      {/* Critical changes have no switch: they always ask (ADR 0027). */}
      <div className="mt-4 rounded-2xl border border-dashed border-line px-4 py-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <LockIcon className="size-4 shrink-0" />
          Always asks you first
        </p>
        <ul className="mt-1.5 list-disc pl-6 text-xs text-brand-muted">
          <li>Google profile changes: categories, services, phone, website, hours and description</li>
          <li>Google posts, offers, events and photos</li>
          <li>Deleting a reply or a photo</li>
          <li>Replies to 1–3★ and unrated reviews</li>
        </ul>
        <p className="mt-1.5 text-xs text-brand-muted">
          AI drafts these and automation can schedule them, but nothing goes
          live until you approve it.
        </p>
      </div>
    </section>
  );
}
