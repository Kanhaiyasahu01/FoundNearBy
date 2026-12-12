-- CreateEnum
CREATE TYPE "AuditStatus" AS ENUM ('RUNNING', 'COMPLETE', 'FAILED');

-- CreateEnum
CREATE TYPE "AuditDimension" AS ENUM ('PROFILE', 'WEBSITE', 'CONVERSION', 'GOOGLE', 'DIRECTORY', 'REVIEWS', 'AI_SEARCH');

-- CreateEnum
CREATE TYPE "FindingSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO');

-- CreateEnum
CREATE TYPE "EvidenceLevel" AS ENUM ('CANONICAL', 'PUBLIC', 'CONNECTED', 'UNAVAILABLE');

-- CreateTable
CREATE TABLE "VisibilityAudit" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "locationId" TEXT,
    "status" "AuditStatus" NOT NULL DEFAULT 'RUNNING',
    "methodologyVersion" TEXT NOT NULL,
    "overallScore" INTEGER,
    "measuredCount" INTEGER NOT NULL DEFAULT 0,
    "totalDimensions" INTEGER NOT NULL DEFAULT 7,
    "summary" TEXT,
    "dimensionScores" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "VisibilityAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditFinding" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "dimension" "AuditDimension" NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "severity" "FindingSeverity" NOT NULL,
    "evidenceLevel" "EvidenceLevel" NOT NULL,
    "actionLabel" TEXT,
    "actionHref" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AuditFinding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VisibilityAudit_businessId_createdAt_idx" ON "VisibilityAudit"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditFinding_auditId_sortOrder_idx" ON "AuditFinding"("auditId", "sortOrder");

-- AddForeignKey
ALTER TABLE "VisibilityAudit" ADD CONSTRAINT "VisibilityAudit_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditFinding" ADD CONSTRAINT "AuditFinding_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "VisibilityAudit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
