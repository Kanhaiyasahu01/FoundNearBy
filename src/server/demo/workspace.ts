import "server-only";

import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { queueGbpCheck } from "@/server/actions/gbp-schedule";
import { loadWorkspaceForOrganization } from "@/server/demo/workspace-shape";
import { buildGoogleFirstProfile } from "@/server/business/gbp-first-profile";
import { saveImportedProfile } from "@/server/business/gbp-import";
import { buildDemoState } from "@/server/channels/gbp/demo/state";
import { prismaDemoStore } from "@/server/channels/gbp/demo/store";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { DEMO_LOCATION_PREFIX, DEMO_ORGANIZATION_PREFIX } from "@/server/demo/config";
import { buildSamplePoints } from "@/server/demo/rank-sample";
import { deleteSubjectData, METHODOLOGY_VERSION, RUN_KIND_GRID, upsertSubject } from "@/server/local-intel";
import { LOCAL_INTEL_APP_REF } from "@/server/local-intel-app/runtime";
import { queueReviewsSync } from "@/server/reputation/schedule";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Demo workspaces are thrown away after this long. */
const KEEP_MS = 2 * DAY_MS;
/** Ceiling on new demos per day, so a script cannot fill the database or run up the AI bill. */
const MAX_PER_DAY = 200;
const KEYWORD = "dentist near me";
const GRID_SIZE = 5;
const RADIUS_M = 2000;

/** Raised when today's demo ceiling is reached. */
export class DemoLimitError extends Error {}

/** Remove demo workspaces older than two days, with their users and ranking rows. */
async function removeExpired(now: Date): Promise<void> {
  const expired = await prisma.organization.findMany({
    where: { id: { startsWith: DEMO_ORGANIZATION_PREFIX }, createdAt: { lt: new Date(now.getTime() - KEEP_MS) } },
    select: { id: true, businesses: { select: { id: true } }, members: { select: { userId: true } } },
    take: 20,
  });
  for (const organization of expired) {
    for (const business of organization.businesses) await deleteSubjectData(prisma, LOCAL_INTEL_APP_REF, business.id);
    await prisma.user.deleteMany({ where: { id: { in: organization.members.map((m) => m.userId) } } });
    await prisma.organization.delete({ where: { id: organization.id } });
  }
}

/** Two finished sample scans (five weeks ago and last week). */
async function seedRankHistory(businessId: string, placeId: string, center: { lat: number; lng: number }, now: Date) {
  const dataSource = "sandbox";
  await upsertSubject(prisma, {
    appRef: LOCAL_INTEL_APP_REF,
    subjectRef: businessId,
    placeId,
    lat: center.lat,
    lng: center.lng,
    countryIso: "IN",
    languageCode: "en",
    keywords: [KEYWORD],
    gridSize: GRID_SIZE,
    radiusM: RADIUS_M,
    scanDay: null,
  });
  for (const { daysAgo, penalty } of [
    { daysAgo: 35, penalty: 4 },
    { daysAgo: 5, penalty: 0 },
  ]) {
    const at = new Date(now.getTime() - daysAgo * DAY_MS);
    const points = buildSamplePoints({ center, gridSize: GRID_SIZE, radiusM: RADIUS_M, subjectPlaceId: placeId, penalty });
    await prisma.localIntelRun.create({
      data: {
        appRef: LOCAL_INTEL_APP_REF,
        subjectRef: businessId,
        kind: RUN_KIND_GRID,
        keyword: KEYWORD,
        languageCode: "en",
        subjectPlaceId: placeId,
        centerLat: center.lat,
        centerLng: center.lng,
        gridSize: GRID_SIZE,
        radiusM: RADIUS_M,
        dataSource,
        status: "SUCCEEDED",
        estimateMicroUsd: 0,
        methodologyVersion: METHODOLOGY_VERSION,
        createdAt: at,
        startedAt: at,
        finishedAt: at,
        settledAt: at,
        points: {
          create: points.map((point) => ({
            ...point,
            correlationKey: `demo:${point.row}:${point.col}`,
            submission: "submitted",
            state: "ok",
            collectedAt: at,
          })),
        },
      },
    });
  }
}

/**
 * Create one reviewer's private demo: a user, a workspace and a dental clinic imported through the same code
 * a real Google import uses, with the first checks queued. Returns the ids the caller signs in with.
 */
export async function createDemoWorkspace(now = new Date()): Promise<{ userId: string; businessId: string }> {
  await removeExpired(now);
  const recent = await prisma.organization.count({
    where: { id: { startsWith: DEMO_ORGANIZATION_PREFIX }, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
  });
  if (recent >= MAX_PER_DAY) throw new DemoLimitError("Demo limit reached");

  const token = randomBytes(9).toString("hex");
  const organizationId = `${DEMO_ORGANIZATION_PREFIX}${token}`;
  const user = await prisma.user.create({
    data: {
      name: "Kanhaiya Lal Sahu",
      email: `kanhaiya.${token.slice(0, 8)}@sahudental.example`,
      role: "OWNER",
      memberships: { create: { role: "OWNER", organization: { create: { id: organizationId, name: "Sahu Dental Clinic" } } } },
    },
    select: { id: true },
  });

  const resourceName = `${DEMO_LOCATION_PREFIX}${token}`;
  await prismaDemoStore.save(organizationId, buildDemoState(resourceName, now));

  const provider = getGbpProvider();
  if (!provider) throw new Error("The demo provider is off");
  const [location] = await provider.listLocations({ organizationId });
  const { businessId } = await saveImportedProfile(loadWorkspaceForOrganization(organizationId), buildGoogleFirstProfile(location), {
    provider: provider.id,
    locationResourceName: resourceName,
    placeId: location.placeId,
    verification: location.verification,
  });

  await seedRankHistory(businessId, location.placeId!, location.latlng!, now);
  await queueGbpCheck(businessId);
  await queueReviewsSync(businessId);
  return { userId: user.id, businessId };
}
