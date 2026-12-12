-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "reviewName" TEXT NOT NULL,
    "starRating" INTEGER,
    "comment" TEXT,
    "reviewerName" TEXT,
    "reviewedAt" TIMESTAMP(3) NOT NULL,
    "replyComment" TEXT,
    "repliedAt" TIMESTAMP(3),
    "isTestData" BOOLEAN NOT NULL DEFAULT false,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Review_businessId_reviewedAt_idx" ON "Review"("businessId", "reviewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Review_businessId_reviewId_key" ON "Review"("businessId", "reviewId");

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
