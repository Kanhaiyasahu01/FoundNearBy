import "server-only";

import { prisma } from "@/lib/prisma";
import type { LocalPostPayload } from "@/server/posts/payload";

/** Largest series the product creates (see `POST_SERIES_MAX`). */
const SERIES_TAKE = 8;

/**
 * Create one AWAITING_APPROVAL `GBP_LOCAL_POST` action (plus its recommendation)
 * per payload, in ONE transaction using two bulk statements (no per-post loop).
 * `batch` makes the recommendation / idempotency keys stable per submission, so
 * a series is never created twice by accident. Returns action ids in payload order.
 */
export async function createPostActions(input: {
  businessId: string;
  externalRef: string;
  title: string;
  batch: string;
  payloads: readonly LocalPostPayload[];
}): Promise<string[]> {
  const { businessId, externalRef, title, batch, payloads } = input;
  const keyFor = (i: number) => `gbp.local_post:${businessId}:${batch}:${i}`;

  return prisma.$transaction(async (tx) => {
    const recommendations = await tx.recommendation.createManyAndReturn({
      data: payloads.map((payload, i) => ({
        businessId,
        key: keyFor(i),
        title,
        detail: payload.summary.slice(0, 280),
        severity: "MEDIUM" as const,
        status: "OPEN" as const,
        evidenceLevel: "CANONICAL" as const,
      })),
      select: { id: true, key: true },
    });
    const idByKey = new Map(recommendations.map((r) => [r.key, r.id]));

    const created = await tx.action.createManyAndReturn({
      data: payloads.map((payload, i) => {
        const key = keyFor(i);
        const recommendationId = idByKey.get(key);
        if (!recommendationId) {
          throw new Error("Recommendation was not created for a post");
        }
        return {
          businessId,
          recommendationId,
          type: "GBP_LOCAL_POST" as const,
          channel: "GOOGLE_BUSINESS_PROFILE" as const,
          status: "AWAITING_APPROVAL" as const,
          idempotencyKey: key,
          externalRef,
          payload,
        };
      }),
      select: { id: true, idempotencyKey: true },
    });

    // createManyAndReturn does not promise row order; restore payload order.
    const idByIdempotencyKey = new Map(
      created.map((a) => [a.idempotencyKey, a.id])
    );
    return payloads.map((_, i) => {
      const id = idByIdempotencyKey.get(keyFor(i));
      if (!id) throw new Error("Action was not created for a post");
      return id;
    });
  });
}

/**
 * Posts of one series that still wait for the owner, scoped to `businessId`
 * (a series id from another tenant simply matches nothing). Oldest first,
 * bounded by the series cap.
 */
export async function findWaitingSeriesPosts(
  businessId: string,
  seriesId: string
): Promise<{ id: string; payload: unknown; attempts: number }[]> {
  return prisma.action.findMany({
    where: {
      businessId,
      type: "GBP_LOCAL_POST",
      status: "AWAITING_APPROVAL",
      payload: { path: ["seriesId"], equals: seriesId },
    },
    orderBy: { createdAt: "asc" },
    take: SERIES_TAKE,
    select: { id: true, payload: true, attempts: true },
  });
}

/**
 * The post action already created for a one-post `batch` of this business
 * (tenant-scoped through the idempotency key), or null. Lets a double click on
 * "share as a post" open the existing draft instead of failing on the key.
 */
export async function findPostActionIdByBatch(
  businessId: string,
  batch: string
): Promise<string | null> {
  const row = await prisma.action.findUnique({
    where: {
      idempotencyKey: `gbp.local_post:${businessId}:${batch}:0`,
    },
    select: { id: true },
  });
  return row?.id ?? null;
}
