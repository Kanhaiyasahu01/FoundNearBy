import type { AuditDimension } from "@/generated/prisma/enums";

/** Bump when weights or scoring rules change so historical audits stay interpretable. */
export const AUDIT_METHODOLOGY_VERSION = "v1";

export type DimensionMeta = {
  key: AuditDimension;
  label: string;
  /** Relative weight among measurable dimensions (product §2.3). */
  weight: number;
};

/**
 * Product dimension order and weights. Dimensions marked unavailable at runtime
 * are dropped from the overall average — they never drag the score down.
 */
export const AUDIT_DIMENSIONS: readonly DimensionMeta[] = [
  { key: "PROFILE", label: "Business profile", weight: 20 },
  { key: "WEBSITE", label: "Website", weight: 20 },
  { key: "CONVERSION", label: "Conversion readiness", weight: 10 },
  { key: "GOOGLE", label: "Google presence", weight: 15 },
  { key: "DIRECTORY", label: "Directories", weight: 15 },
  { key: "REVIEWS", label: "Reviews", weight: 15 },
  { key: "AI_SEARCH", label: "AI search", weight: 5 },
];

/** Dimensions v1 never measures — shown as “Not enough data”. */
export const V1_UNAVAILABLE: ReadonlySet<AuditDimension> = new Set([
  "DIRECTORY",
  "REVIEWS",
  "AI_SEARCH",
]);
