import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { AgentStatusCard } from "@/components/local-intel/agent-status-card";
import { BeforeAfterCard } from "@/components/local-intel/before-after-card";
import { CompetitorAnalysisCard } from "@/components/local-intel/competitor-analysis-card";
import { CompetitorsCard } from "@/components/local-intel/competitors-card";
import { HistoryCard } from "@/components/local-intel/history-card";
import { ReportDayCard } from "@/components/local-intel/report-day-card";
import { isDemoOrganization } from "@/server/demo/config";
import { ScanPanel } from "@/components/local-intel/scan-panel";
import { SetupCard } from "@/components/local-intel/setup-card";
import { TestGuardCard } from "@/components/local-intel/test-guard-card";
import { ReportsNav } from "@/components/reports/reports-nav";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { analyzeCompetitors } from "@/server/local-intel-app/competitor-analysis";
import { loadMapsRanking } from "@/server/local-intel-app/load";
import { loadOwnStanding } from "@/server/local-intel-app/own-standing";
import { buildCompetitorViews } from "@/server/local-intel-app/view-model";

type MapsRankingViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);

/** At most this many characters of a message from the address are shown. */
const MESSAGE_LIMIT = 200;

/**
 * The Maps ranking report: a heat map of where the business shows up on Google Maps, and who beats it. The setup card comes
 * first when nothing is saved. Everything is read after the session check, and the business comes from the session.
 */
export async function MapsRankingView({ searchParams }: MapsRankingViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");

  // Account says the demo plan is sample data, and its sample rankings are not a test-mode provider's "not found" list.
  const demo = isDemoOrganization(workspace.organizationId);
  const params = await searchParams;
  const data = await loadMapsRanking({ businessId: workspace.business.id, keywordParam: first(params.keyword) });
  const error = first(params.error)?.slice(0, MESSAGE_LIMIT);
  const rivals = data.state !== "not_set_up" && data.run !== null && data.points.length > 0 ? buildCompetitorViews(data.points, data.limits.competitorsShown) : [];
  const analysis = rivals.length > 0 ? analyzeCompetitors(await loadOwnStanding(workspace.business.id, workspace.business.category), rivals) : null;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Reports"
        title="Maps ranking"
        description="Where your business shows up on Google Maps from every part of your area, and who is beating you."
      />
      <ReportsNav active="maps" />

      {data.state === "not_set_up" ? (
        <p className="mt-6 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
          Map ranking is not set up for this app yet. It needs a data provider to be configured by whoever runs FoundNearBy.
        </p>
      ) : (
        <>
          {data.dataSource === "sandbox" && !demo ? (
            <div role="note" className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
              <p className="font-semibold">Sample data</p>
              <p className="mt-0.5 text-xs">
                This is the data provider&apos;s free test mode. It returns the same sample list at every point, and your business is not in
                it, so the map shows &ldquo;not found&rdquo; everywhere. It proves the screen and the flow work, not your real ranking.
              </p>
            </div>
          ) : data.testMode ? (
            <p className="mt-4 rounded-2xl bg-paper-deep px-4 py-3 text-xs text-brand-muted">
              Real data from Google Maps. Each scan costs real money, so it is limited and shown before you start.
            </p>
          ) : null}

          {first(params.saved) ? (
            <p role="status" className="mt-4 rounded-2xl bg-lime/40 px-4 py-3 text-sm text-accent-ink">
              Setup saved.
            </p>
          ) : null}
          {first(params.started) ? (
            <p role="status" className="mt-4 rounded-2xl bg-lime/40 px-4 py-3 text-sm text-accent-ink">
              Scan started. Results appear below as they arrive.
            </p>
          ) : null}
          {first(params.dayset) ? (
            <p role="status" className="mt-4 rounded-2xl bg-lime/40 px-4 py-3 text-sm text-accent-ink">
              Saved. Your Maps ranking will be checked on that day each month.
            </p>
          ) : null}
          {first(params.reused) ? (
            <p role="status" className="mt-4 rounded-2xl bg-lime/40 px-4 py-3 text-sm text-accent-ink">
              You already ran this scan recently, so we are showing it again instead of buying a new one.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="mt-4 rounded-2xl border border-line px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          ) : null}

          {data.guard !== null ? <TestGuardCard guard={data.guard} /> : null}
          {data.manualControls ? <SetupCard data={data} /> : data.subject === null ? <AgentStatusCard needsGoogle={data.needsGoogle} agentScans={data.agentScans} /> : null}
          {!demo && data.subject !== null && data.effectiveScanDay !== null ? (
            <ReportDayCard scanDay={data.scanDay} effectiveDay={data.effectiveScanDay} nextScan={data.nextScan} />
          ) : null}
          <ScanPanel data={data} pointParam={first(params.point)} />
          {data.beforeAfter !== null && data.run !== null ? (
            <BeforeAfterCard data={data.beforeAfter} latest={data.run} latestPoints={data.points} base={data.map} areaName={data.areaName} businessName={data.businessName} keyword={data.keyword ?? ""} />
          ) : null}
          {analysis !== null ? <CompetitorAnalysisCard analysis={analysis} /> : null}
          {data.run !== null && data.points.length > 0 ? (
            <CompetitorsCard
              rows={rivals}
              namesStored={data.storesCompetitorNames}
              partial={data.run.status === "PARTIAL"}
            />
          ) : null}
          <HistoryCard runs={data.recentRuns} />
        </>
      )}
    </div>
  );
}
