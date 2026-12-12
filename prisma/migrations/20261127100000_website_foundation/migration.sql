-- AlterEnum
ALTER TYPE "ActionType" ADD VALUE 'WEBSITE_GENERATE';

-- CreateEnum
CREATE TYPE "WebsiteSiteStatus" AS ENUM ('NOT_STARTED', 'BUILDING', 'LIVE', 'NEEDS_ATTENTION');

-- AlterTable
ALTER TABLE "Business" ADD COLUMN "websiteSuggestions" JSONB;

-- CreateTable
CREATE TABLE "WebsiteSite" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'vibesdk',
    "externalAppId" TEXT,
    "status" "WebsiteSiteStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "liveUrl" TEXT,
    "lastDeployedAt" TIMESTAMP(3),
    "linkedOnGoogle" BOOLEAN NOT NULL DEFAULT false,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteSite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WebsiteSite_businessId_key" ON "WebsiteSite"("businessId");

-- AddForeignKey
ALTER TABLE "WebsiteSite" ADD CONSTRAINT "WebsiteSite_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
