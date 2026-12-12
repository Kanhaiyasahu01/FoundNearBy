import "server-only";

import { prisma } from "@/lib/prisma";
import { loadOpenDescriptionActionId } from "@/server/improvements/weekly";
import { progressSince, type SinceProgress } from "@/server/optimization/findings-model";
import { servicesGap, type ServicesGap } from "@/server/optimization/startup-insights-model";
import type { FixCheckState } from "@/server/optimization/fix-check-model";
import { loadFixCheckStates } from "@/server/optimization/fix-check-store";
import {
  buildHomeScoreModel,
  buildScoreTiles,
  withDraftLinks,
  withGoogleSearchLinks,
  type HomeScoreModel,
  type HomeTask,
  type ScoreTile,
} from "@/server/optimization/home-model";
import { readReviewStats } from "@/server/optimization/review-stats";
import { loadStoredScan } from "@/server/optimization/scan";
import { recordWeek, WEEKLY_COVERED_RULES, weeksInARow, type WeeklyPlan } from "@/server/optimization/weekly-plan";
import { loadWeeklyPlan } from "@/server/optimization/weekly-plan-load";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { sendsWithoutTap, STARS } from "@/server/reputation/reply-rules";
import { loadReviewReplyRules } from "@/server/reputation/reply-rules-store";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type HomeScore = {
  model: HomeScoreModel;
  /** The four small scores under the hero. */
  tiles: readonly ScoreTile[];
  /** Review replies drafted and waiting for the owner. */
  reviewsWaiting: number;
  /** This week's four habits (or a locked plan before verification). */
  plan: WeeklyPlan;
  /** Weeks in a row on track, including this one once it is. */
  weeksInARow: number;
  /** Failing checks the weekly plan does not already show: the rest of the to-do list. */
  otherFixes: readonly HomeTask[];
  /** Before and after since the first scored check; null before there is one. */
  progress: SinceProgress | null;
  /** Services Google lists for the category against the listing's own, from the stored scan; null when none. */
  servicesGap: ServicesGap | null;
  /** What each "I've done this" fix shows: waiting for its re-check, or Google still shows it. */
  fixStates: Record<string, FixCheckState>;
};

/**
 * What the Home score card needs, from cheap database reads only (the stored scan, the saved
 * automation settings, synced reviews, and a few counts). It never calls Google: the worker scans,
 * Home only reads the result.
 */
export async function loadHomeScore(businessId: string, googleUrl?: string | null): Promise<HomeScore> {
  const now = new Date();
  const [scan, reviewsWaiting, sentThisWeek, rules, autopilot, reviews] = await Promise.all([
    loadStoredScan(businessId),
    prisma.action.count({
      where: { businessId, type: "GBP_REVIEW_REPLY", status: "AWAITING_APPROVAL" },
    }),
    // What the agent and the owner actually got out to Google this week.
    prisma.action.count({
      where: {
        businessId,
        status: { in: ["SUBMITTED", "VERIFIED"] },
        submittedAt: { gte: new Date(now.getTime() - WEEK_MS) },
      },
    }),
    loadReviewReplyRules(businessId),
    loadPostAutopilot(businessId),
    readReviewStats(businessId, now),
  ]);

  const fixStates = await loadFixCheckStates(businessId, scan?.scannedAt ?? null, now);
  // A description rewrite FoundNearBy prepared: the description tasks open it, not Google.
  const model = withGoogleSearchLinks(
    withDraftLinks(buildHomeScoreModel(scan, now), await loadOpenDescriptionActionId(businessId)),
    googleUrl
  );
  const tiles = buildScoreTiles({
    sentThisWeek,
    customerActions: scan?.stats.customerActions ?? null,
    unverified: model.state === "unverified",
    automation: {
      autoReplyHighStars: STARS.some((star) => sendsWithoutTap(rules.stars[star], star)),
      autoPosts: autopilot.config.enabled,
    },
    reviews,
  });

  const { plan, weekKey } = await loadWeeklyPlan(businessId, scan, now, autopilot.config.timeZone, reviewsWaiting);
  // Past weeks from the stored history, plus this week (same shared week key as the worker).
  const history = scan?.stats.weeks ?? [];
  const withThisWeek = plan.state === "active" ? recordWeek(history, weekKey, plan.done) : history;

  return {
    model,
    tiles,
    reviewsWaiting,
    plan,
    weeksInARow: weeksInARow(withThisWeek, weekKey),
    otherFixes: model.tasks.filter((task) => !WEEKLY_COVERED_RULES.includes(task.id)),
    progress: progressSince(scan),
    servicesGap: servicesGap(scan?.stats.serviceMenu),
    fixStates,
  };
}
