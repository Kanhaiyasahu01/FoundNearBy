CREATE TABLE "Promo" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "caption" TEXT NOT NULL,
    "byAi" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Promo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Promo_reviewId_key" ON "Promo"("reviewId");
CREATE INDEX "Promo_businessId_idx" ON "Promo"("businessId");

ALTER TABLE "Promo" ADD CONSTRAINT "Promo_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Promo" ADD CONSTRAINT "Promo_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE ON UPDATE CASCADE;
