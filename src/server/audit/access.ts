import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type {
  AuditDimension,
  AuditStatus,
  EvidenceLevel,
  FindingSeverity,
} from "@/generated/prisma/enums";
import type { DimensionScore } from "@/server/audit/score";

export type AuditFindingView = {
  id: string;
  dimension: AuditDimension;
  key: string;
  title: string;
  detail: string;
  severity: FindingSeverity;
  evidenceLevel: EvidenceLevel;
  actionLabel: string | null;
  actionHref: string | null;
};

export type AuditSnapshot = {
  id: string;
  status: AuditStatus;
  methodologyVersion: string;
  overallScore: number | null;
  measuredCount: number;
  totalDimensions: number;
  summary: string | null;
  dimensions: DimensionScore[];
  findings: AuditFindingView[];
  createdAt: Date;
  completedAt: Date | null;
};

function parseDimensions(value: unknown): DimensionScore[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is DimensionScore => {
    if (!item || typeof item !== "object") return false;
    const row = item as Record<string, unknown>;
    return typeof row.key === "string" && typeof row.label === "string";
  });
}

const auditSelect = {
  id: true,
  status: true,
  methodologyVersion: true,
  overallScore: true,
  measuredCount: true,
  totalDimensions: true,
  summary: true,
  dimensionScores: true,
  createdAt: true,
  completedAt: true,
  findings: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      dimension: true,
      key: true,
      title: true,
      detail: true,
      severity: true,
      evidenceLevel: true,
      actionLabel: true,
      actionHref: true,
    },
  },
} as const;

function toSnapshot(row: {
  id: string;
  status: AuditStatus;
  methodologyVersion: string;
  overallScore: number | null;
  measuredCount: number;
  totalDimensions: number;
  summary: string | null;
  dimensionScores: unknown;
  createdAt: Date;
  completedAt: Date | null;
  findings: AuditFindingView[];
}): AuditSnapshot {
  return {
    id: row.id,
    status: row.status,
    methodologyVersion: row.methodologyVersion,
    overallScore: row.overallScore,
    measuredCount: row.measuredCount,
    totalDimensions: row.totalDimensions,
    summary: row.summary,
    dimensions: parseDimensions(row.dimensionScores),
    findings: row.findings,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

/**
 * Latest audit for a business (any status). Cached per request so the page
 * and dashboard CTA can share one read.
 */
export const getLatestAudit = cache(
  async (businessId: string): Promise<AuditSnapshot | null> => {
    const row = await prisma.visibilityAudit.findFirst({
      relationLoadStrategy: "join",
      where: { businessId },
      orderBy: { createdAt: "desc" },
      select: auditSelect,
    });
    return row ? toSnapshot(row) : null;
  }
);

/**
 * Load one audit by id, scoped to a business the caller already owns.
 * Returns null when the id is unknown or belongs to another tenant.
 */
export const getAuditForBusiness = cache(
  async (
    businessId: string,
    auditId: string
  ): Promise<AuditSnapshot | null> => {
    const row = await prisma.visibilityAudit.findFirst({
      relationLoadStrategy: "join",
      where: { id: auditId, businessId },
      select: auditSelect,
    });
    return row ? toSnapshot(row) : null;
  }
);
