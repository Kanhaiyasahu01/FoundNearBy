-- CreateTable
CREATE TABLE "FixCheck" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FixCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FixCheck_businessId_idx" ON "FixCheck"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "FixCheck_businessId_ruleId_key" ON "FixCheck"("businessId", "ruleId");

-- AddForeignKey
ALTER TABLE "FixCheck" ADD CONSTRAINT "FixCheck_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
