import "server-only";

import { prisma } from "@/lib/prisma";
import { getLatestRun, getSubject, isTerminalStatus, listRunPoints } from "@/server/local-intel";
import { getLocalIntelRuntimeForBusiness } from "@/server/local-intel-app/business-runtime";
import { LOCAL_INTEL_APP_REF } from "@/server/local-intel-app/runtime";
import { buildGridCells, summarizeRunPoints, type GridCell } from "@/server/local-intel-app/view-model";

/** Who starts scans: the owner presses the buttons (the testing version), the AI agent does it (production), or nobody yet. */
export type ScanMode = "manual" | "agent" | "off";

/** What the Home card shows. Each state is something the owner can act on, never a blank. */
export type MapsSummary =
  | { readonly state: "off" }
  | { readonly state: "not_set_up"; readonly sample: boolean; readonly mode: ScanMode }
  | { readonly state: "no_scan"; readonly sample: boolean; readonly mode: ScanMode; readonly keyword: string }
  | { readonly state: "running"; readonly sample: boolean; readonly keyword: string; readonly scored: number; readonly total: number }
  | {
      readonly state: "ready";
      readonly sample: boolean;
      readonly keyword: string;
      readonly cells: GridCell[][];
      readonly averageRank: number | null;
      readonly topShare: number | null;
      readonly foundShare: number | null;
      readonly scored: number;
      readonly total: number;
      readonly finishedAt: Date | null;
      readonly failed: boolean;
    };

/**
 * A light read for Home: the newest scan of the business's first keyword, in the active data source. Off when no data
 * provider is configured, so the card is simply absent until the feature is set up. The business comes from the session.
 */
export async function loadMapsSummary(businessId: string): Promise<MapsSummary> {
  const runtime = await getLocalIntelRuntimeForBusiness(businessId);
  if (runtime === null) return { state: "off" };
  const sample = runtime.provider.isSandbox;
  const subject = await getSubject(prisma, LOCAL_INTEL_APP_REF, businessId);
  const keyword = subject?.keywords[0];
  const mode: ScanMode = runtime.manualControls ? "manual" : runtime.agentScans ? "agent" : "off";
  if (subject === null || keyword === undefined) return { state: "not_set_up", sample, mode };

  const run = await getLatestRun(prisma, {
    appRef: LOCAL_INTEL_APP_REF,
    subjectRef: businessId,
    keyword,
    dataSource: sample ? "sandbox" : "live",
  });
  if (run === null) return { state: "no_scan", sample, mode, keyword };

  const points = await listRunPoints(prisma, run.id);
  const summary = summarizeRunPoints(points);
  if (!isTerminalStatus(run.status)) {
    return { state: "running", sample, keyword, scored: summary.scored, total: summary.total };
  }
  return {
    state: "ready",
    sample,
    keyword,
    cells: buildGridCells(points, run.gridSize),
    averageRank: summary.averageRank,
    topShare: summary.topShare,
    foundShare: summary.foundShare,
    scored: summary.scored,
    total: summary.total,
    finishedAt: run.finishedAt,
    failed: summary.scored === 0,
  };
}
