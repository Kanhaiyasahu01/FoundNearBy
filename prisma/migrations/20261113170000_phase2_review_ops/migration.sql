-- Recurring review sync + review-request links (a leading competitor Phase 2).
ALTER TABLE "Business" ADD COLUMN "lastReviewsSyncAt" TIMESTAMP(3);

CREATE INDEX "Business_lastReviewsSyncAt_idx" ON "Business"("lastReviewsSyncAt");

ALTER TABLE "ChannelProfile" ADD COLUMN "placeId" TEXT;

CREATE TABLE "ReviewRequestLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "clickCount" INTEGER NOT NULL DEFAULT 0,
    "lastClickedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewRequestLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReviewRequestLink_token_key" ON "ReviewRequestLink"("token");
CREATE UNIQUE INDEX "ReviewRequestLink_businessId_key" ON "ReviewRequestLink"("businessId");
CREATE INDEX "ReviewRequestLink_businessId_idx" ON "ReviewRequestLink"("businessId");

ALTER TABLE "ReviewRequestLink" ADD CONSTRAINT "ReviewRequestLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
