import "server-only";

import { prisma } from "@/lib/prisma";
import { getLatestRun, getSubject, isTerminalStatus, listRunPoints } from "@/server/local-intel";
import { getLocalIntelRuntimeForBusiness } from "@/server/local-intel-app/business-runtime";
import { analyzeCompetitors, type CompetitorAnalysis } from "@/server/local-intel-app/competitor-analysis";
import { loadOwnStanding } from "@/server/local-intel-app/own-standing";
import { LOCAL_INTEL_APP_REF } from "@/server/local-intel-app/runtime";
import { buildCompetitorViews } from "@/server/local-intel-app/view-model";

/**
 * The comparison for Home, from the newest finished scan of the first keyword. A read only: it never starts or buys a
 * scan. Null when there is nothing honest to compare yet, or nobody ranks above the business.
 */
export async function loadHomeComparison(businessId: string, category: string): Promise<(CompetitorAnalysis & { keyword: string }) | null> {
  const runtime = await getLocalIntelRuntimeForBusiness(businessId);
  if (runtime === null) return null;
  const keyword = (await getSubject(prisma, LOCAL_INTEL_APP_REF, businessId))?.keywords[0];
  if (keyword === undefined) return null;
  const run = await getLatestRun(prisma, {
    appRef: LOCAL_INTEL_APP_REF,
    subjectRef: businessId,
    keyword,
    dataSource: runtime.provider.isSandbox ? "sandbox" : "live",
  });
  if (run === null || !isTerminalStatus(run.status)) return null;
  const rivals = buildCompetitorViews(await listRunPoints(prisma, run.id), runtime.limits.competitorsShown);
  if (rivals.length === 0) return null;
  const analysis = analyzeCompetitors(await loadOwnStanding(businessId, category), rivals);
  return analysis === null ? null : { ...analysis, keyword };
}
