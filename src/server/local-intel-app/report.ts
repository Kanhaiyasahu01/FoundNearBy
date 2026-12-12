import "server-only";

import { prisma } from "@/lib/prisma";
import {
  compareRuns,
  getBaselineRun,
  getFirstFinishedRunAt,
  getSubject,
  listFinishedRuns,
  listRunPoints,
  summarizePoints,
  type DataSource,
  type DistanceUnit,
  type PointRecord,
  type RunComparison,
  type RunRecord,
} from "@/server/local-intel";
import { areaOfRun, loadBasemaps } from "@/server/local-intel-app/basemap";
import { queueMissingBasemaps } from "@/server/local-intel-app/basemap-later";
import { resolveMapBase, type MapBase } from "@/server/local-intel-app/map-config";
import { getLocalIntelRuntimeForBusiness } from "@/server/local-intel-app/business-runtime";
import { LOCAL_INTEL_APP_REF } from "@/server/local-intel-app/runtime";
import { distanceUnitForCountry } from "@/server/local-intel-app/setup-model";
import { areaNameOf, runSignature } from "@/server/local-intel-app/view-model";

/** How many keywords the monthly report draws. The rest are one tap away on the Maps ranking screen. */
export const REPORT_KEYWORDS_SHOWN = 3;

/**
 * One keyword's two maps, the way a leading competitor shows them by default: the first scan ever made (the baseline) and the latest, with
 * whether they can be compared fairly. The improvement is "since you started", which grows month on month.
 */
export type ReportKeyword = {
  readonly keyword: string;
  readonly latest: RunRecord;
  readonly latestPoints: readonly PointRecord[];
  /** What sits behind the latest scan's pins. */
  readonly latestMap: MapBase;
  /** What sits behind the first scan's pins; null when the latest is the first. It can differ when the area was changed in between. */
  readonly baselineMap: MapBase | null;
  /** The first finished scan ever made for this keyword, or null when the latest scan is the first. */
  readonly baseline: RunRecord | null;
  readonly baselinePoints: readonly PointRecord[];
  /** Null when there is no earlier scan to compare with. */
  readonly comparison: RunComparison | null;
};

/** What the monthly report's maps section shows. Each state is something the owner can act on, never a blank. */
export type MapsReportData =
  | { readonly state: "off" }
  | { readonly state: "not_set_up" }
  | { readonly state: "no_scans" }
  | {
      readonly state: "ready";
      readonly dataSource: DataSource;
      /** Kilometres or miles, by the business's country, for the area line. */
      readonly distanceUnit: DistanceUnit;
      readonly areaName: string | null;
      readonly keywords: readonly ReportKeyword[];
      /** How many more keywords are saved than the report draws. */
      readonly moreKeywords: number;
    };

/**
 * When this business's first scan finished being made, or null when there is none (or the feature is off). It decides which past
 * months can be opened. Only the active data source is read. The business comes from the session.
 */
export async function loadFirstScanAt(businessId: string): Promise<Date | null> {
  const runtime = await getLocalIntelRuntimeForBusiness(businessId);
  if (runtime === null) return null;
  return getFirstFinishedRunAt(prisma, {
    appRef: LOCAL_INTEL_APP_REF,
    subjectRef: businessId,
    dataSource: runtime.provider.isSandbox ? "sandbox" : "live",
  });
}

/**
 * The maps section of the monthly report: for each of the first few keywords, the latest finished scan made before `before`
 * (the end of the reported month) next to the first scan ever made, as a leading competitor does by default. Only the active data source is
 * read, so sample and real scans are never mixed. The business comes from the session, never from the request.
 */
export async function loadMapsReport(params: { businessId: string; before: Date }): Promise<MapsReportData> {
  const runtime = await getLocalIntelRuntimeForBusiness(params.businessId);
  if (runtime === null) return { state: "off" };
  const dataSource: DataSource = runtime.provider.isSandbox ? "sandbox" : "live";

  const [subject, business] = await Promise.all([
    getSubject(prisma, LOCAL_INTEL_APP_REF, params.businessId),
    prisma.business.findUnique({
      where: { id: params.businessId },
      select: { locations: { where: { isPrimary: true }, take: 1, select: { city: true, locality: true } } },
    }),
  ]);
  if (subject === null) return { state: "not_set_up" };

  const candidates = subject.keywords.slice(0, REPORT_KEYWORDS_SHOWN);
  const perKeyword = await Promise.all(
    candidates.map(async (keyword): Promise<Omit<ReportKeyword, "latestMap" | "baselineMap"> | null> => {
      const scope = { appRef: LOCAL_INTEL_APP_REF, subjectRef: params.businessId, keyword, dataSource };
      const [[latest], first] = await Promise.all([listFinishedRuns(prisma, { ...scope, before: params.before, take: 1 }), getBaselineRun(prisma, scope)]);
      if (latest === undefined) return null;
      // When the latest scan is the first one there is nothing earlier to compare with.
      const baseline = first !== null && first.id !== latest.id ? first : null;
      const [latestPoints, baselinePoints] = await Promise.all([
        listRunPoints(prisma, latest.id),
        baseline === null ? Promise.resolve([] as PointRecord[]) : listRunPoints(prisma, baseline.id),
      ]);
      const comparison =
        baseline === null
          ? null
          : compareRuns(
              { signature: runSignature(baseline), summary: summarizePoints(baselinePoints) },
              { signature: runSignature(latest), summary: summarizePoints(latestPoints) },
            );
      return { keyword, latest, latestPoints, baseline, baselinePoints, comparison };
    }),
  );

  const found = perKeyword.filter((k): k is NonNullable<typeof k> => k !== null);
  if (found.length === 0) return { state: "no_scans" };

  // The background for every map in the report, from one query. Pictures that do not exist yet are drawn after the page is sent.
  const runs = found.flatMap((k) => (k.baseline === null ? [k.latest] : [k.latest, k.baseline]));
  const lookup = await loadBasemaps(runs.map(areaOfRun), resolveMapBase(process.env));
  queueMissingBasemaps(lookup);
  const keywords: ReportKeyword[] = found.map((k) => ({
    ...k,
    latestMap: lookup.baseFor(areaOfRun(k.latest)),
    baselineMap: k.baseline === null ? null : lookup.baseFor(areaOfRun(k.baseline)),
  }));

  return {
    state: "ready",
    dataSource,
    distanceUnit: distanceUnitForCountry(subject.countryIso),
    areaName: areaNameOf(business?.locations[0]),
    keywords,
    moreKeywords: Math.max(0, subject.keywords.length - candidates.length),
  };
}
