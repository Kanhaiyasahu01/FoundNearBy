-- AlterTable
ALTER TABLE "Business" ADD COLUMN "lastPilotDailyAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Business_lastPilotDailyAt_idx" ON "Business"("lastPilotDailyAt");

-- AlterEnum
ALTER TYPE "ActionType" ADD VALUE 'GBP_MEDIA_CREATE';
