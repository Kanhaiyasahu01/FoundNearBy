import "server-only";

import { prisma } from "@/lib/prisma";
import { GBP_DETECT_JOB } from "@/server/actions/gbp-jobs";
import { getLatestAudit } from "@/server/audit/access";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { AutomationSwitch } from "@/server/improvements/first-run-model";
import { loadFirstRun } from "@/server/improvements/first-run";
import { loadOpenDescriptionActionId } from "@/server/improvements/weekly";
import { loadProfileImprovements } from "@/server/improvements/settings-store";
import { isLlmConfigured } from "@/server/llm/config";
import {
  buildFacts,
  groupFindings,
  progressSince,
  type FindingGroup,
  type SinceProgress,
} from "@/server/optimization/findings-model";
import type { FixCheckState } from "@/server/optimization/fix-check-model";
import { loadFixCheckStates } from "@/server/optimization/fix-check-store";
import { buildHomeScoreModel, withDraftLinks, withGoogleSearchLinks } from "@/server/optimization/home-model";
import { readReviewStats } from "@/server/optimization/review-stats";
import { loadStoredScan } from "@/server/optimization/scan";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";

/** `pending`: the first check has not finished. `unverified`: Google says the listing is not verified. */
export type FindingsState = "pending" | "unverified" | "limited" | "ready";

export type Findings = {
  state: FindingsState;
  /** When the stored check was made (ISO), so an older report says how old it is. */
  scannedAt: string | null;
  score: number | null;
  /** Everything fixed together would add this many points (a ceiling). */
  potentialGain: number;
  issueCount: number;
  groups: readonly FindingGroup[];
  facts: readonly string[];
  progress: SinceProgress | null;
  /** What each "I've done this" fix shows (waiting for its re-check, or Google still shows it). */
  fixStates: Record<string, FixCheckState>;
  /** The switches of the automation card; null once the owner closed it. */
  firstRun: AutomationSwitch[] | null;
  /** Weekly work really runs for this business (improvements or posts), so the page can say so. */
  weeklyRuns: boolean;
  /** The free audit, shown while the listing is unverified (it needs no Google data). */
  audit: { id: string; score: number | null } | null;
};

/**
 * Is a Google check queued or running for this business right now? Home uses it, only while it has
 * no stored check yet, to show "Running your findings" with a progress bar: true while the check is
 * on its way, false when nothing is coming (a failed job), so the bar never spins for nothing.
 */
export async function isFirstCheckRunning(businessId: string): Promise<boolean> {
  const open = await prisma.job.findFirst({
    where: {
      type: GBP_DETECT_JOB,
      status: { in: ["QUEUED", "RUNNING"] },
      payload: { path: ["businessId"], equals: businessId },
    },
    select: { id: true },
  });
  return open !== null;
}

/**
 * Everything the findings page shows, from stored data only (the worker scans, the page reads): no
 * Google call. Safe to render and to poll while the first check is still running.
 */
export async function loadFindings(businessId: string, googleUrl?: string | null): Promise<Findings> {
  const now = new Date();
  const [scan, improvements, autopilot, firstRun, repliesWaiting, reviews, openDescription, latestAudit] =
    await Promise.all([
      loadStoredScan(businessId),
      loadProfileImprovements(businessId),
      loadPostAutopilot(businessId),
      loadFirstRun(businessId),
      prisma.action.count({ where: { businessId, type: "GBP_REVIEW_REPLY", status: "AWAITING_APPROVAL" } }),
      readReviewStats(businessId, now),
      loadOpenDescriptionActionId(businessId),
      getLatestAudit(businessId),
    ]);

  const aiOn = isLlmConfigured();
  const canPost = getGbpProvider()?.capabilities().posts === "supported";
  const improvementsRun = improvements.enabled && aiOn;
  const postsRun = autopilot.config.enabled && canPost && aiOn;

  const fixStates = await loadFixCheckStates(businessId, scan?.scannedAt ?? null, now);
  const model = withGoogleSearchLinks(withDraftLinks(buildHomeScoreModel(scan, now), openDescription), googleUrl);
  const groups =
    model.state === "scored"
      ? groupFindings(model.tasks, {
          improvementsRun,
          postsRun,
          canTurnOn: aiOn,
          firstRunOpen: firstRun !== null,
          repliesWaiting,
        })
      : [];

  return {
    state: model.state === "scored" ? "ready" : model.state,
    scannedAt: scan?.scannedAt ?? null,
    score: model.score,
    potentialGain: model.potentialGain,
    issueCount: model.tasks.length,
    groups,
    facts: model.state === "scored" ? buildFacts({ customerActions: scan?.stats.customerActions ?? null, reviews }) : [],
    progress: progressSince(scan),
    fixStates,
    firstRun,
    weeklyRuns: improvementsRun || postsRun,
    audit:
      latestAudit?.status === "COMPLETE" ? { id: latestAudit.id, score: latestAudit.overallScore } : null,
  };
}
