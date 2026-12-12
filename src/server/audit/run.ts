import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { BusinessSnapshot } from "@/server/business/access";
import { computeVisibilityAudit } from "@/server/audit/score";

/** Insert the RUNNING row an audit job will later complete. */
export async function createRunningAudit(
  business: BusinessSnapshot
): Promise<string> {
  const audit = await prisma.visibilityAudit.create({
    data: {
      businessId: business.id,
      locationId: business.location?.id ?? null,
      status: "RUNNING",
      methodologyVersion: "v1",
      totalDimensions: 7,
    },
    select: { id: true },
  });
  return audit.id;
}

/**
 * Score a business into an existing RUNNING audit row. Marks the row FAILED
 * (and rethrows) if scoring fails, so a crash never leaves it RUNNING.
 */
export async function completeVisibilityAudit(
  auditId: string,
  business: BusinessSnapshot
) {
  const audit = { id: auditId };

  try {
    const result = await computeVisibilityAudit(business);

    await prisma.$transaction([
      prisma.auditFinding.createMany({
        data: result.findings.map((item) => ({
          auditId: audit.id,
          dimension: item.dimension,
          key: item.key,
          title: item.title,
          detail: item.detail,
          severity: item.severity,
          evidenceLevel: item.evidenceLevel,
          actionLabel: item.actionLabel,
          actionHref: item.actionHref,
          sortOrder: item.sortOrder,
        })),
      }),
      prisma.visibilityAudit.update({
        where: { id: audit.id },
        data: {
          status: "COMPLETE",
          methodologyVersion: result.methodologyVersion,
          overallScore: result.overallScore,
          measuredCount: result.measuredCount,
          totalDimensions: result.totalDimensions,
          summary: result.summary,
          dimensionScores: result.dimensions as unknown as Prisma.InputJsonValue,
          completedAt: new Date(),
        },
      }),
    ]);

    return audit.id;
  } catch (error) {
    await prisma.visibilityAudit.update({
      where: { id: audit.id },
      data: {
        status: "FAILED",
        summary:
          error instanceof Error
            ? error.message.slice(0, 200)
            : "Audit failed unexpectedly",
        completedAt: new Date(),
      },
    });
    throw error;
  }
}
