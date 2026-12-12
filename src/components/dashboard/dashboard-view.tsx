import { ChartColumnIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BusinessSwitcherMobileHint } from "@/components/app/business-switcher";
import { AttentionFeed } from "@/components/dashboard/attention-feed";
import { FirstRunCard } from "@/components/dashboard/first-run-card";
import { HomeHero } from "@/components/dashboard/home-hero";
import { HomeNumbers, HomeNumbersSkeleton } from "@/components/dashboard/home-numbers";
import { MapsRankingCard, MapsRankingCardSkeleton } from "@/components/dashboard/maps-ranking-card";
import { ReviewSnapshotCard, ReviewSnapshotSkeleton } from "@/components/dashboard/review-snapshot-card";
import { ServicesGapCard } from "@/components/dashboard/services-gap-card";
import { hasConnectedListing } from "@/server/business/connected";
import { InsightRail } from "@/components/dashboard/insight-card";
import { AuditInsightCard, RecentInsightCard } from "@/components/dashboard/insight-cards";
import { WeekCard } from "@/components/dashboard/week-card";
import { ReadyCard } from "@/components/ready/ready-card";
import { VerifyListingBanner } from "@/components/business/verify-listing-banner";
import { RunningFindingsBanner } from "@/components/findings/running-findings-banner";
import { SinceCard } from "@/components/findings/since-card";
import { isFirstCheckRunning } from "@/server/optimization/findings";
import { InsightSegmentBoundary } from "@/components/errors/insight-segment-boundary";
import { ProfileHealthCard } from "@/components/dashboard/profile-health-card";
import { HomeSection, NeedsYouHeadline, SectionDivider } from "@/components/dashboard/home-section";
import { loadAttentionFeed } from "@/server/attention/feed";
import { countNeedsYou } from "@/server/attention/needs-count";
import { PHOTO_TASK_IDS, withProfilePhotoRequest } from "@/server/attention/photo-request";
import { PlanStrip } from "@/components/billing/plan-strip";
import { CompetitorStrip } from "@/components/dashboard/competitor-strip";
import { getLatestAudit } from "@/server/audit/access";
import { requireRole } from "@/server/auth/guards";
import { presentUser } from "@/server/auth/present-user";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { loadListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import { loadVerificationState } from "@/server/channels/gbp/verification-state";
import { verifyCue } from "@/server/channels/gbp/verify-cue";
import { listRecentAutomations } from "@/server/dashboard/recent-automations";
import { evaluateProfileHealth } from "@/server/health/profile-health";
import { loadShowFirstRun } from "@/server/improvements/first-run";
import { googleSearchUrl } from "@/server/optimization/home-model";
import { loadHomeScore } from "@/server/optimization/home";
import { loadReadyList } from "@/server/ready/ready";
import { getLocalIntelRuntime } from "@/server/local-intel-app/runtime";
import { isDemoEnabled } from "@/server/demo/config";

/** Recent-automation rows are small; three fit a rail card. */
const RECENT_LIMIT = 3;

type DashboardViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function parseVerifyFlash(
  raw: string | string[] | undefined
): "still" | "ok" | "error" | "reconnect" | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "still" || value === "ok" || value === "error" || value === "reconnect") return value;
  return null;
}

/**
 * Home for business owners and agency partners (admins are redirected to
 * /admin; owners who have not finished onboarding go to the wizard, which sends
 * completed owners back here — see OnboardingView).
 *
 * Layout is an app launcher, not a long feed: hero banner (identity, strength,
 * scores) → "Needs you" (only when something is waiting) → quick-access icon
 * grid for every tool → a snap-scroll rail of insight cards. The phone first
 * screen holds the hero plus the first launcher cards; web turns the same blocks
 * into a 2-column launcher and a 3-column insight grid.
 *
 * DB round-trips: session + workspace (cached, shared with the shell), then one
 * parallel batch of seven reads (incl. listing verification gate); Listing
 * activity streams in its own Suspense. Top-bar Activity loads its own cached
 * feed (not on Home — Needs you covers urgency).
 *
 * `searchParams` is awaited here (inside the page Suspense) so `?verify=` flash
 * does not block the instant shell.
 */
export async function DashboardView({ searchParams }: DashboardViewProps) {
  const params = searchParams ? await searchParams : {};
  const verifyFlash = parseVerifyFlash(params.verify);

  const user = await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  const business = workspace?.business ?? null;

  if (needsOnboarding(workspace) || !business) redirect("/onboarding");

  const { firstName } = presentUser(user);

  const [latestAudit, home, recent, attention, health, listingGate, ready, showFirstRun] = await Promise.all([
    getLatestAudit(business.id),
    loadHomeScore(business.id, googleSearchUrl({ name: business.name, city: business.location?.city })),
    listRecentAutomations(business.id, RECENT_LIMIT),
    loadAttentionFeed(business.id),
    evaluateProfileHealth(business),
    loadListingVerificationGate(business.id),
    loadReadyList(business.id),
    loadShowFirstRun(business.id),
  ]);
  // The profile's own photo request (too few or no recent photos) joins the feed unless a waiting post already
  // asks for one: at most ONE photo request is ever shown. The count says what the two lists below it show.
  // While the profile is not verified nothing can be uploaded to Google, so no photo is asked for.
  const photoTask = listingGate.blocked
    ? null
    : (PHOTO_TASK_IDS.map((id) => home.model.tasks.find((task) => task.id === id)).find(Boolean) ?? null);
  const attentionItems = (
    listingGate.blocked
      ? attention.items.filter((item) => item.kind !== "add_photo")
      : withProfilePhotoRequest(attention.items, business.id, photoTask, new Date())
  );
  // The same to-do is never listed twice: the photo-count fix is asked in "To do now", so it leaves "This week".
  const profilePhotoAsked = attentionItems.some((item) => item.kind === "add_photo" && item.href === photoTask?.href);
  const otherFixes = profilePhotoAsked
    ? home.otherFixes.filter((task) => !PHOTO_TASK_IDS.includes(task.id))
    : home.otherFixes;
  const needsCount = countNeedsYou(ready.total, attentionItems);
  // The hero's "this week" tile moved here so the banner stays short: how much went to Google this week.
  const weekTile = home.tiles.find((tile) => tile.key === "week");
  const sentThisWeekHint = weekTile ? (weekTile.value === "0" ? "Nothing sent to Google yet." : `${weekTile.value} sent to Google.`) : "";
  const justStarted = params.started === "1";
  // Right after connecting Google there is no stored check yet: show the running bar, but only while
  // a check is really queued or running (one cheap read, and only in this state).
  const firstCheckRunning = home.model.state === "pending" ? await isFirstCheckRunning(business.id) : false;

  // Why the listing is not in good standing, read live (one cheap call, only for an owner whose
  // listing is already known to be not verified). Null falls back to the common wording.
  const cue = verifyCue(
    listingGate,
    await loadVerificationState(workspace?.organizationId ?? "", listingGate)
  );

  const contact = business.location?.phone ?? business.location?.whatsapp ?? null;
  const place = [business.location?.locality, business.location?.city]
    .filter(Boolean)
    .join(", ");

  const auditComplete = latestAudit?.status === "COMPLETE";
  const auditRunning = latestAudit?.status === "RUNNING";
  const auditHref = auditComplete ? `/audit/${latestAudit.id}` : "/audit";
  const auditLabel =
    auditComplete && latestAudit.overallScore !== null
      ? `Audit score ${latestAudit.overallScore}`
      : auditRunning
        ? "Preparing your first audit"
        : "Run the free audit";
  const auditHint = auditComplete
    ? "See gaps and what to fix next."
    : auditRunning
      ? "Takes a few seconds. Open to see progress."
      : "Checks profile, contact options, Google link and website.";

  return (
    <div className="w-full min-w-0 space-y-4">
      <header>
        <p className="text-xs font-semibold text-brand-muted md:text-sm">
          {user.role === UserRole.AGENCY ? "Agency workspace" : "Owner workspace"}
        </p>
        {/* The button shares the name's row and is centred on it. One place for every report;
            weekly and monthly updates today, more kinds later. */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 truncate font-display text-2xl font-semibold tracking-tight text-ink md:text-4xl">
            Hi, {firstName}
          </h1>
          <Link
            href="/tools/reports"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-95"
          >
            <ChartColumnIcon aria-hidden className="size-4" />
            Reports
          </Link>
        </div>
        <Suspense fallback={null}>
          <BusinessSwitcherMobileHint />
        </Suspense>
      </header>

      {/* The first step: shown (in red) above everything while Google reports the listing not
          verified, with the exact reason read live from Google. */}
      <VerifyListingBanner gate={listingGate} flash={verifyFlash} cue={cue} />

      {/* The hook, first: who ranks above this business and what to do. Absent until a finished scan shows one. */}
      <InsightSegmentBoundary title="Who ranks above you">
        <Suspense fallback={null}>
          <CompetitorStrip businessId={business.id} category={business.category} />
        </Suspense>
      </InsightSegmentBoundary>

      <HomeHero
        businessName={business.name}
        category={business.category}
        place={place}
        contact={contact}
        score={home.model}
        tiles={home.tiles.filter((tile) => tile.key === "automation" || tile.key === "reviews")}
        verifyCue={cue}
      />

      <Suspense fallback={null}>
        <PlanStrip organizationId={workspace?.organizationId ?? ""} />
      </Suspense>

      {/* The first check is on its way: a moving bar, replaced by the score the moment it is stored. */}
      {firstCheckRunning ? <RunningFindingsBanner /> : null}

      {/* The one-time choice to let FoundNearBy do the weekly work (or the note right after the tap). */}
      {showFirstRun || justStarted ? <FirstRunCard started={!showFirstRun && justStarted} /> : null}

      {/* 1. What waits for the owner: said once as a count, then the prepared items to approve, then everything
          else that needs a person (failed sends, verification, changes on Google, enquiries, a photo, a review
          to ask for). The count is the sum of the two lists below it. */}
      <HomeSection title="To do now">
        <NeedsYouHeadline count={needsCount} locked={listingGate.blocked} />
        <ReadyCard list={ready} locked={listingGate.blocked} />
        <AttentionFeed
          items={attentionItems}
          failedCount={attention.failedCount}
          verifyListingCount={attention.verifyListingCount}
          listingChangeCount={attention.listingChangeCount}
        />
      </HomeSection>

      {/* 2. Why to come back: this week's four habits and the other fixes, then the services Google lists for the
          category that the profile does not show. */}
      <HomeSection title="This week" hint={`${sentThisWeekHint} Small steps help more customers find you.`}>
        <WeekCard plan={home.plan} weeksInARow={home.weeksInARow} model={home.model} otherFixes={otherFixes} fixStates={home.fixStates} />
        <ServicesGapCard gap={home.servicesGap} locked={listingGate.blocked} />
      </HomeSection>

      {/* 3. How it is going: real before and after since the first check, the customer numbers, the reviews. */}
      <HomeSection title="How you are doing">
        {/* Premium: where the business shows up on Google Maps. Always here when the feature is set up, so it is seen every visit. */}
        {getLocalIntelRuntime() !== null || isDemoEnabled() ? (
          <InsightSegmentBoundary title="Where you rank on Google Maps">
            <Suspense fallback={<MapsRankingCardSkeleton />}>
              <MapsRankingCard businessId={business.id} />
            </Suspense>
          </InsightSegmentBoundary>
        ) : null}

        {/* Real before and after since the first check; only when something actually changed. */}
        {home.progress?.hasProgress ? <SinceCard progress={home.progress} linkToReport /> : null}

        <InsightSegmentBoundary title="How customers found you">
          <Suspense fallback={<HomeNumbersSkeleton />}>
            <HomeNumbers
              businessId={business.id}
              openFixes={home.model.tasks.length}
              potentialGain={home.model.potentialGain}
              topFix={
                home.model.tasks[0]
                  ? { label: home.model.tasks[0].label, href: home.model.tasks[0].href, external: home.model.tasks[0].external }
                  : null
              }
            />
          </Suspense>
        </InsightSegmentBoundary>

        {/* Where the reviews stand, from the stored reviews: rating, stars, replies waiting, oldest unanswered. */}
        <InsightSegmentBoundary title="Your reviews">
          <Suspense fallback={<ReviewSnapshotSkeleton />}>
            <ReviewSnapshotCard
              businessId={business.id}
              connected={hasConnectedListing(business.location ?? null)}
              locked={listingGate.blocked}
            />
          </Suspense>
        </InsightSegmentBoundary>
      </HomeSection>

      {/* 4. Reference, folded away so the page stays short: what the agent did lately, the profile health and the
          free audit. Every tool the owner runs on demand lives under the Tools tab (ADR 0034), not here. */}
      <SectionDivider title="More" />
      <details className="group rounded-3xl border border-line bg-card px-4 py-1 sm:px-5">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3">
          <span>
            <span className="block font-display text-base font-semibold text-ink">Activity and checks</span>
            <span className="block text-xs text-brand-muted">What FoundNearBy did lately and profile health</span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-ink underline group-open:hidden">Show</span>
          <span className="hidden shrink-0 text-sm font-semibold text-ink underline group-open:inline">Hide</span>
        </summary>
        <div className="pb-3">
          <InsightRail title="Agent activity and checks" hideTitle>
            <RecentInsightCard rows={recent} />
            <ProfileHealthCard health={health} />
            {/* One score on Home: the audit number only shows while there is no profile score yet. */}
            {home.model.state !== "scored" ? <AuditInsightCard label={auditLabel} hint={auditHint} href={auditHref} /> : null}
          </InsightRail>
        </div>
      </details>
    </div>
  );
}
