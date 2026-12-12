import "server-only";

import { Channel } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  compareRuns,
  estimateGridScan,
  formatMicroUsd,
  getBaselineRun,
  getLatestRun,
  getSubject,
  isTerminalStatus,
  listRecentRuns,
  listRunPoints,
  nextScanDate,
  readSpendSnapshot,
  scanDayFor,
  summarizePoints,
  type DataSource,
  type RunComparison,
  type Limits,
  type PointRecord,
  type RunRecord,
  type SubjectRecord,
} from "@/server/local-intel";
import { areaOfRun, loadBasemaps } from "@/server/local-intel-app/basemap";
import { queueMissingBasemaps } from "@/server/local-intel-app/basemap-later";
import { resolveMapBase, type MapBase } from "@/server/local-intel-app/map-config";
import { getLocalIntelRuntimeForBusiness } from "@/server/local-intel-app/business-runtime";
import { LOCAL_INTEL_APP_REF } from "@/server/local-intel-app/runtime";
import { areaNameOf, runSignature } from "@/server/local-intel-app/view-model";

/** How many past scans the history shows. */
const HISTORY_LENGTH = 5;

/** Why a scan cannot be started right now, in words the owner can read. Null when it can. */
export type ScanBlock = string | null;

/** The state of the real-test fences, shown only while real scans are on. */
export type GuardStatus = {
  readonly allowed: boolean;
  readonly paused: boolean;
  /** The live balance, read free just now, or null if it could not be read. */
  readonly balanceMicroUsd: number | null;
  readonly testBudgetMicroUsd: number;
  readonly testSpentMicroUsd: number;
  readonly maxPointsPerScan: number;
  readonly minBalanceMicroUsd: number;
};

/** The first scan of this keyword next to the latest, when the two measure the same thing. */
export type BeforeAfter = {
  readonly baseline: RunRecord;
  readonly baselinePoints: readonly PointRecord[];
  /** What sits behind the first scan's pins. It can differ from the latest scan's when the area was changed in between. */
  readonly baselineMap: MapBase;
  readonly comparison: RunComparison;
};

/** Everything the Maps ranking screen needs for one business. */
export type MapsRankingData =
  | { readonly state: "not_set_up" }
  | {
      readonly state: "ready";
      readonly dataSource: DataSource;
      readonly businessId: string;
      readonly businessName: string;
      /** The Google place ID found on the connected profile, if there is one. */
      readonly profilePlaceId: string | null;
      /** The country on the business's location. It is shown for the owner to confirm, never assumed. */
      readonly profileCountry: string | null;
      readonly limits: Limits;
      readonly subject: SubjectRecord | null;
      readonly keyword: string | null;
      readonly run: RunRecord | null;
      readonly points: readonly PointRecord[];
      /** What a scan of the current settings costs, as text ("Free sample scan" or "about $0.0054"). */
      readonly costText: string | null;
      readonly scanBlock: ScanBlock;
      readonly storesCompetitorNames: boolean;
      /** True in the real-data test profile only: the screen then shows limits, the cost and a spend tick. */
      readonly testMode: boolean;
      /** True in the testing version: the screen then shows the "Set up from Google" and "Scan now" buttons. */
      readonly manualControls: boolean;
      /** True when the agent starts the monthly scans by itself (production, monthly scans on). */
      readonly agentScans: boolean;
      /** True when there is no setup and no connected Google listing to set one up from. */
      readonly needsGoogle: boolean;
      /** The day of the month (1 to 28) the owner chose for the monthly scan, or null when they have not. */
      readonly scanDay: number | null;
      /** The day the monthly scan actually runs on: the chosen day, else the staggered day picked for them. Null with no setup. */
      readonly effectiveScanDay: number | null;
      /** The day the next scan is due, for telling the owner when to expect the report. Null with no setup. */
      readonly nextScan: Date | null;
      /** What sits behind the heat map's pins: map tiles, or the plain schematic background. Never absent. */
      readonly map: MapBase;
      /** The business's area (locality, else city), named on the plain background. Null when not known. */
      readonly areaName: string | null;
      /** Set when the first finished scan is older than the latest, so there is a before and an after. */
      readonly beforeAfter: BeforeAfter | null;
      /** The newest scans, newest first, with what each cost. */
      readonly recentRuns: readonly RunRecord[];
      /** Set only while real scans are on. */
      readonly guard: GuardStatus | null;
    };

/**
 * Loads the screen's data for one business. The business comes from the session, never from the request. Reads are
 * independent after the first lookup, so there is no waterfall. Sandbox and real runs are never mixed: only runs of the
 * active data source are shown (rule 17).
 */
export async function loadMapsRanking(params: { businessId: string; keywordParam: string | undefined }): Promise<MapsRankingData> {
  const runtime = await getLocalIntelRuntimeForBusiness(params.businessId);
  if (runtime === null) return { state: "not_set_up" };
  const { provider } = runtime;
  const dataSource: DataSource = provider.isSandbox ? "sandbox" : "live";

  const [business, channel, subject] = await Promise.all([
    prisma.business.findUnique({
      where: { id: params.businessId },
      select: { name: true, locations: { where: { isPrimary: true }, take: 1, select: { country: true, city: true, locality: true } } },
    }),
    prisma.channelProfile.findFirst({
      where: { channel: Channel.GOOGLE_BUSINESS_PROFILE, location: { businessId: params.businessId } },
      select: { placeId: true },
    }),
    getSubject(prisma, LOCAL_INTEL_APP_REF, params.businessId),
  ]);
  if (business === null) return { state: "not_set_up" };

  const keyword = subject === null ? null : subject.keywords.includes(params.keywordParam ?? "") ? (params.keywordParam ?? null) : (subject.keywords[0] ?? null);
  const run =
    subject !== null && keyword !== null
      ? await getLatestRun(prisma, { appRef: LOCAL_INTEL_APP_REF, subjectRef: params.businessId, keyword, dataSource })
      : null;
  const points = run === null ? [] : await listRunPoints(prisma, run.id);

  // Before and after: the first finished scan of this keyword next to the latest, only if the latest has finished too.
  const baselineRun =
    subject !== null && keyword !== null && run !== null && isTerminalStatus(run.status)
      ? await getBaselineRun(prisma, { appRef: LOCAL_INTEL_APP_REF, subjectRef: params.businessId, keyword, dataSource })
      : null;

  // The background behind each map: a paid tile provider, else our own stored picture of the area, else the plain one. Pictures
  // that do not exist yet are drawn after this page is sent, so the next visit shows them.
  const tileBase = resolveMapBase(process.env);
  const lookup = await loadBasemaps([run, baselineRun].filter((r): r is RunRecord => r !== null).map(areaOfRun), tileBase);
  queueMissingBasemaps(lookup);

  let beforeAfter: BeforeAfter | null = null;
  if (baselineRun !== null && run !== null && baselineRun.id !== run.id) {
    const baselinePoints = await listRunPoints(prisma, baselineRun.id);
    beforeAfter = {
      baseline: baselineRun,
      baselinePoints,
      baselineMap: lookup.baseFor(areaOfRun(baselineRun)),
      comparison: compareRuns(
        { signature: runSignature(baselineRun), summary: summarizePoints(baselinePoints) },
        { signature: runSignature(run), summary: summarizePoints(points) },
      ),
    };
  }

  const recentRuns = subject === null ? [] : await listRecentRuns(prisma, { appRef: LOCAL_INTEL_APP_REF, subjectRef: params.businessId, dataSource, take: HISTORY_LENGTH });

  // The real-test fences, with the live balance read free just now. Test profile only, never the sandbox or production.
  let guard: GuardStatus | null = null;
  const live = runtime.liveGuard;
  if (!provider.isSandbox && live !== null && live.testMode && live.allowedSubjects !== null && live.testBudgetMicroUsd !== null && live.maxPointsPerScan !== null) {
    const [snapshot, balance] = await Promise.all([
      readSpendSnapshot(prisma, { appRef: LOCAL_INTEL_APP_REF, subjectRef: params.businessId, now: new Date() }),
      provider.accountBalance().then(
        (b) => b.balanceMicroUsd,
        () => null,
      ),
    ]);
    guard = {
      allowed: live.allowedSubjects.has(params.businessId),
      paused: live.paused,
      balanceMicroUsd: balance,
      testBudgetMicroUsd: live.testBudgetMicroUsd,
      testSpentMicroUsd: snapshot.liveTestMicroUsd,
      maxPointsPerScan: live.maxPointsPerScan,
      minBalanceMicroUsd: live.minBalanceMicroUsd,
    };
  }

  let scanBlock: ScanBlock = null;
  if (provider.capabilities().mapsRank !== "supported") {
    scanBlock = runtime.testProfile ? "Real scans are switched off for this setup." : "Map scans are not available right now.";
  } else if (!provider.isSandbox && runtime.liveGuard?.paused) {
    scanBlock = runtime.testProfile ? "Real scans are paused." : "Map scans are not available right now.";
  } else if (!provider.isSandbox && runtime.liveGuard?.allowedSubjects != null && !runtime.liveGuard.allowedSubjects.has(params.businessId)) {
    scanBlock = "This business is not on the list allowed for real test scans.";
  }

  // The cost is shown for sample scans (free) and in the real-data test profile. In production the owner never sees it.
  const costText =
    subject === null || (!provider.isSandbox && !runtime.testProfile)
      ? null
      : provider.isSandbox
        ? "Free sample scan"
        : `about ${formatMicroUsd(estimateGridScan({ gridSize: subject.gridSize, keywords: 1, mode: "standard" }, provider.prices()).microUsd)}`;

  return {
    state: "ready",
    dataSource,
    businessId: params.businessId,
    businessName: business.name,
    profilePlaceId: channel?.placeId ?? null,
    profileCountry: business.locations[0]?.country ?? null,
    limits: runtime.limits,
    subject,
    keyword,
    run,
    points,
    costText,
    scanBlock,
    storesCompetitorNames: runtime.storeCompetitorIdentity,
    testMode: runtime.testProfile,
    manualControls: runtime.manualControls,
    map: run === null ? tileBase : lookup.baseFor(areaOfRun(run)),
    areaName: areaNameOf(business.locations[0]),
    agentScans: runtime.agentScans,
    needsGoogle: subject === null && channel?.placeId == null,
    scanDay: subject?.scanDay ?? null,
    effectiveScanDay: subject === null ? null : scanDayFor(params.businessId, subject.scanDay),
    nextScan:
      subject === null
        ? null
        : nextScanDate({
            now: new Date(),
            subjectRef: params.businessId,
            // A scan that failed before anything was bought does not count as this month's, the same rule the agent uses.
            lastScanAt: run !== null && !(run.status === "FAILED" && run.chargedMicroUsd === 0) ? run.createdAt : null,
            preferredDay: subject.scanDay,
          }),
    beforeAfter,
    recentRuns,
    guard,
  };
}
