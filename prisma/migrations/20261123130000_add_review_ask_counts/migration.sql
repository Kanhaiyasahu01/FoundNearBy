-- AlterTable
ALTER TABLE "ReviewRequestLink" ADD COLUMN     "lastSentAt" TIMESTAMP(3),
ADD COLUMN     "sentCount" INTEGER NOT NULL DEFAULT 0;
