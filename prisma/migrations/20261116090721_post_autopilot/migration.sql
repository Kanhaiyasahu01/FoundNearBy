-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "lastPostAutopilotAt" TIMESTAMP(3),
ADD COLUMN     "postAutomation" JSONB;
