import "server-only";

import { createHash } from "node:crypto";
import type { InputJsonValue } from "@/generated/prisma/internal/prismaNamespace";
import { prisma } from "@/lib/prisma";
import type { RemoteContact } from "@/server/actions/gbp-diff";
import { approvedPayloadSchema } from "@/server/actions/payload";
import {
  attributeChange,
  diffSnapshots,
  type SentByFoundNearBy,
} from "@/server/guard/diff";
import { buildSnapshot, parseSnapshot } from "@/server/guard/snapshot";
import type { SyncChange } from "@/server/guard/sync-copy";
import { loadIgnoredFields } from "@/server/guard/watch";
import type { GbpLocation } from "@/server/channels/gbp/types";

/** Change history older than this is dropped on the next run, so it stays small. */
const HISTORY_DAYS = 180;
/** Longest before/after text kept per change. */
const MAX_VALUE_LENGTH = 1000;

function shortHash(value: string | null): string {
  return createHash("sha256")
    .update(value ?? "")
    .digest("hex")
    .slice(0, 12);
}

/** A structured value as a JSON column input; absent stays absent (the column stays null). */
function asJson(value: unknown): InputJsonValue | undefined {
  return value === undefined ? undefined : (value as InputJsonValue);
}

function clip(value: string | null): string | null {
  return value === null ? null : value.slice(0, MAX_VALUE_LENGTH);
}

export type RecordResult = {
  /** True when this run only took the first look (or restarted it); nothing is reported. */
  baseline: boolean;
  /** How many new changes were written. */
  recorded: number;
  /**
   * The differences this run found against the previous snapshot (empty on a baseline, or
   * when another run already moved the snapshot on). The working-copy sync uses them to tell
   * a service Google removed from one that was never there.
   */
  changes: SyncChange[];
};

/**
 * Profile change guard (ADR 0028): compare the listing Google shows NOW with
 * the last snapshot, record what changed, then keep the new snapshot.
 *
 * - The first look, and any look at a different listing than the snapshot was
 *   taken from (for example moving from test data to real Google), only sets the
 *   baseline: nothing is reported, so a switch never floods the owner.
 * - Values are compared by key, so Google reformatting a phone or website is not
 *   a change.
 * - A change is "FOUNDNEARBY" only when one of our sent actions explains it;
 *   everything else is "OUTSIDE" (Google does not say who edited).
 * - The snapshot swap checks its version, and each change has an idempotency key,
 *   so two overlapping runs record a change once.
 *
 * Read-only against Google (it only uses a listing detect already read). It
 * writes our own tables and never any action: restoring goes through approval.
 */
export async function recordListingChanges(input: {
  businessId: string;
  /** Provider-prefixed listing id the snapshot belongs to. */
  externalRef: string;
  location: GbpLocation;
  remote: RemoteContact;
  now?: Date;
}): Promise<RecordResult> {
  const { businessId, externalRef, location, remote } = input;
  const now = input.now ?? new Date();
  const next = buildSnapshot(location);

  const prev = await prisma.listingSnapshot.findUnique({ where: { businessId } });
  const prevData = prev ? parseSnapshot(prev.data) : null;

  if (!prev || prev.externalId !== externalRef || !prevData) {
    await prisma.listingSnapshot.upsert({
      where: { businessId },
      create: { businessId, externalId: externalRef, data: next, takenAt: now },
      update: {
        externalId: externalRef,
        data: next,
        takenAt: now,
        version: { increment: 1 },
      },
    });
    return { baseline: true, recorded: 0, changes: [] };
  }

  const changes = diffSnapshots(prevData, next);

  const sent: SentByFoundNearBy[] =
    changes.length === 0
      ? []
      : (
          await prisma.action.findMany({
            where: {
              businessId,
              type: "GBP_PROFILE_UPDATE",
              status: { in: ["SUBMITTED", "VERIFIED"] },
              submittedAt: { gte: prev.takenAt },
            },
            select: { approvedPayload: true },
          })
        ).flatMap((row) => {
          const approved = approvedPayloadSchema.safeParse(row.approvedPayload);
          return approved.success
            ? [{ field: approved.data.field, value: approved.data.value }]
            : [];
        });

  // A field the owner stopped watching is still recorded, but as already seen, so the
  // history is complete and nothing alerts. The snapshot moves on either way.
  const ignored =
    changes.length === 0 ? new Set<string>() : new Set(await loadIgnoredFields(businessId));

  const rows = changes.map((change) => ({
    businessId,
    externalId: externalRef,
    field: change.field,
    before: clip(change.before),
    after: clip(change.after),
    beforeData: asJson(change.beforeData),
    afterData: asJson(change.afterData),
    source: attributeChange(change.field, remote, sent),
    status: ignored.has(change.field) ? ("ACKNOWLEDGED" as const) : ("OPEN" as const),
    idempotencyKey: [
      "chg",
      businessId,
      change.field,
      prev.version,
      shortHash(change.beforeKey),
      shortHash(change.afterKey),
    ].join(":"),
  }));

  return prisma.$transaction(async (tx) => {
    // Only the run that still sees the version it read may move the snapshot on.
    const swapped = await tx.listingSnapshot.updateMany({
      where: { businessId, version: prev.version },
      data: { data: next, takenAt: now, version: { increment: 1 } },
    });
    if (swapped.count === 0) return { baseline: false, recorded: 0, changes: [] };

    const created =
      rows.length > 0
        ? await tx.listingChange.createMany({ data: rows, skipDuplicates: true })
        : { count: 0 };
    await tx.listingChange.deleteMany({
      where: {
        businessId,
        detectedAt: { lt: new Date(now.getTime() - HISTORY_DAYS * 86_400_000) },
      },
    });
    return {
      baseline: false,
      recorded: created.count,
      changes: changes.map((c) => ({
        field: c.field,
        beforeData: c.beforeData,
        afterData: c.afterData,
      })),
    };
  });
}
