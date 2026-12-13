import { ArrowLeftIcon, CheckCircle2Icon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageIntro } from "@/components/app/page-intro";
import { AutomationCard } from "@/components/account/automation-card";
import { ScrollToHash } from "@/components/business/scroll-to-hash";
import {
  ReviewRulesCard,
  ReviewRulesCardSkeleton,
} from "@/components/automation/review-rules-card";
import {
  PilotCard,
  PilotCardSkeleton,
} from "@/components/automation/pilot-card";
import {
  PostAutopilotCard,
  PostAutopilotCardSkeleton,
} from "@/components/automation/post-autopilot-card";
import {
  ProfileImprovementsCard,
  ProfileImprovementsCardSkeleton,
} from "@/components/automation/profile-improvements-card";
import {
  WebsiteSuggestionsCard,
  WebsiteSuggestionsCardSkeleton,
} from "@/components/automation/website-suggestions-card";
import { PromoSuggestionsCard } from "@/components/automation/promo-suggestions-card";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { listRecentAutomations } from "@/server/dashboard/recent-automations";
import { getGbpProvider } from "@/server/channels/gbp/factory";

type AutomationViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * What runs for the owner: one card per kind of work, then what ran lately. Each card sits in a wrapper with an
 * anchor (`#review-rules`, `#post-autopilot`, `#profile-improvements`, `#pilot`) that is in the first HTML, because
 * the cards stream in later; a fix such as "Turn on replies for 4 and 5 stars" opens right at its card.
 * (The "coming soon" list and the two shortcut rows that repeat Tools were removed: less to read.)
 */
export async function AutomationView({
  searchParams,
}: AutomationViewProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const params = searchParams ? await searchParams : {};
  const saved = params.saved === "1";
  const pilotQueued = params.pilot === "1";
  const error =
    typeof params.error === "string" ? params.error.slice(0, 200) : undefined;

  const recent = await listRecentAutomations(workspace.business.id);
  const postsSupported = getGbpProvider()?.capabilities().posts === "supported";

  return (
    <div className="mx-auto w-full max-w-2xl">
      <ScrollToHash />
      <Link
        href="/dashboard"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        Home
      </Link>
      <PageIntro
        eyebrow="Automation"
        title="What runs for you"
        description="Choose what FoundNearBy does by itself. You approve anything that changes your Google profile."
      />

      {saved ? (
        <p
          role="status"
          className="mt-5 flex items-center gap-2 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          <CheckCircle2Icon className="size-4" />
          Saved.
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}
      {pilotQueued ? (
        <p
          role="status"
          className="mt-5 flex items-center gap-2 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          <CheckCircle2Icon className="size-4" />
          Check queued. Refresh in a few seconds.
        </p>
      ) : null}

      <div className="fnb-desktop-automationGrid">
        <div className="mt-6">
          <AutomationCard />
        </div>

        <div id="review-rules" className="scroll-mt-24">
          <Suspense fallback={<ReviewRulesCardSkeleton />}>
            <ReviewRulesCard />
          </Suspense>
        </div>

        <div id="promos" className="scroll-mt-24">
          <Suspense fallback={null}>
            <PromoSuggestionsCard businessId={workspace.business.id} />
          </Suspense>
        </div>

        {postsSupported ? (
          <div id="post-autopilot" className="scroll-mt-24">
            <Suspense fallback={<PostAutopilotCardSkeleton />}>
              <PostAutopilotCard businessId={workspace.business.id} />
            </Suspense>
          </div>
        ) : null}

        <div id="profile-improvements" className="scroll-mt-24">
          <Suspense fallback={<ProfileImprovementsCardSkeleton />}>
            <ProfileImprovementsCard businessId={workspace.business.id} />
          </Suspense>
        </div>

        <div id="website-suggestions" className="scroll-mt-24">
          <Suspense fallback={<WebsiteSuggestionsCardSkeleton />}>
            <WebsiteSuggestionsCard businessId={workspace.business.id} />
          </Suspense>
        </div>

        <div id="pilot" className="scroll-mt-24">
          <Suspense fallback={<PilotCardSkeleton />}>
            <PilotCard businessId={workspace.business.id} />
          </Suspense>
        </div>

      </div>

      <section className="mt-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            Recent automations
          </h2>
          <Link
            href="/actions"
            className="text-xs font-semibold text-brand-muted active:text-ink"
          >
            All actions
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-line bg-card px-4 py-5 text-sm text-brand-muted">
            Nothing yet. Work appears here as FoundNearBy prepares it.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {recent.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/actions/${item.id}`}
                  className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 active:bg-lime/30"
                >
                  <CheckCircle2Icon className="size-5 shrink-0 text-accent-ink" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-xs text-brand-muted">
                      {item.statusLabel}
                      {item.autoApproved ? " · Autopilot" : ""} ·{" "}
                      {item.createdAt.toLocaleString()}
                    </span>
                  </span>
                  <ChevronRightIcon className="size-5 shrink-0 text-brand-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
