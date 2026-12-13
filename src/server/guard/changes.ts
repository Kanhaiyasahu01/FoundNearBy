import "server-only";

import { prisma } from "@/lib/prisma";
import { canRestoreChange } from "@/server/guard/restore-rules";
import {
  GUARD_FIELD_LABEL,
  GUARD_FIELDS,
  type GuardField,
} from "@/server/guard/snapshot";

/** One recorded change as the screens need it (never the Prisma row). */
export type ListingChangeView = {
  id: string;
  field: GuardField;
  fieldLabel: string;
  before: string | null;
  after: string | null;
  /** FoundNearBy sent it, or it was changed outside FoundNearBy. */
  source: "FOUNDNEARBY" | "OUTSIDE";
  status: "OPEN" | "ACKNOWLEDGED";
  detectedAt: Date;
  /** Recorded with its old value, so "Put back" (categories) or "Add back" (services) can be offered. */
  canRestore: boolean;
};

/** Most changes listed at once; history is already pruned to 180 days. */
const LIST_LIMIT = 50;

/** True when a stored field name is one the guard watches (older or odd rows are skipped). */
export function isGuardField(value: string): value is GuardField {
  return (GUARD_FIELDS as readonly string[]).includes(value);
}

/**
 * How many changes made OUTSIDE FoundNearBy still wait to be looked at: one
 * indexed count scoped to the business, for the Home alert. A database that does
 * not have the guard tables yet counts as zero (logged), so Home never breaks.
 */
export async function countOpenOutsideChanges(
  businessId: string
): Promise<{ count: number; newestAt: Date | null }> {
  try {
    const where = { businessId, source: "OUTSIDE", status: "OPEN" } as const;
    const [count, newest] = await Promise.all([
      prisma.listingChange.count({ where }),
      prisma.listingChange.findFirst({
        where,
        orderBy: { detectedAt: "desc" },
        select: { detectedAt: true },
      }),
    ]);
    return { count, newestAt: newest?.detectedAt ?? null };
  } catch (error) {
    console.error("listing changes: count failed", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return { count: 0, newestAt: null };
  }
}

/** Newest recorded changes for one business: open ones first, then earlier ones. */
export async function listListingChanges(
  businessId: string
): Promise<ListingChangeView[]> {
  const rows = await prisma.listingChange.findMany({
    where: { businessId },
    orderBy: [{ status: "asc" }, { detectedAt: "desc" }],
    take: LIST_LIMIT,
    select: {
      id: true,
      field: true,
      before: true,
      after: true,
      source: true,
      status: true,
      detectedAt: true,
      beforeData: true,
      afterData: true,
    },
  });
  return rows.flatMap((row) =>
    isGuardField(row.field)
      ? [
          {
            id: row.id,
            field: row.field,
            fieldLabel: GUARD_FIELD_LABEL[row.field],
            before: row.before,
            after: row.after,
            source: row.source,
            status: row.status,
            detectedAt: row.detectedAt,
            canRestore: canRestoreChange(row),
          },
        ]
      : []
  );
}

/**
 * Mark one change as seen. Scoped to the business (taken from the session by the
 * caller), so another business's id is simply not found. Only OPEN changes move.
 */
export async function acknowledgeListingChange(
  businessId: string,
  changeId: string
): Promise<void> {
  await prisma.listingChange.updateMany({
    where: { id: changeId, businessId, status: "OPEN" },
    data: { status: "ACKNOWLEDGED" },
  });
}

/** Mark every open change for the business as seen. */
export async function acknowledgeAllListingChanges(
  businessId: string
): Promise<void> {
  await prisma.listingChange.updateMany({
    where: { businessId, status: "OPEN" },
    data: { status: "ACKNOWLEDGED" },
  });
}
