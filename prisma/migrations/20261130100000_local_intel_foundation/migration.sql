-- CreateTable
CREATE TABLE "LocalIntelSubject" (
    "id" TEXT NOT NULL,
    "appRef" TEXT NOT NULL,
    "subjectRef" TEXT NOT NULL,
    "placeId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "countryIso" TEXT NOT NULL,
    "languageCode" TEXT NOT NULL,
    "keywords" JSONB NOT NULL,
    "gridSize" INTEGER NOT NULL,
    "radiusM" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalIntelSubject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalIntelRun" (
    "id" TEXT NOT NULL,
    "appRef" TEXT NOT NULL,
    "subjectRef" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "languageCode" TEXT NOT NULL,
    "subjectPlaceId" TEXT NOT NULL,
    "centerLat" DOUBLE PRECISION NOT NULL,
    "centerLng" DOUBLE PRECISION NOT NULL,
    "gridSize" INTEGER NOT NULL,
    "radiusM" INTEGER NOT NULL,
    "dataSource" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "estimateMicroUsd" INTEGER NOT NULL,
    "chargedMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "settledAt" TIMESTAMP(3),
    "methodologyVersion" INTEGER NOT NULL,
    "pollRound" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "LocalIntelRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalIntelGridPoint" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "row" INTEGER NOT NULL,
    "col" INTEGER NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "correlationKey" TEXT NOT NULL,
    "taskRef" TEXT,
    "submission" TEXT NOT NULL DEFAULT 'pending',
    "state" TEXT NOT NULL DEFAULT 'pending',
    "rank" INTEGER,
    "sightings" JSONB,
    "skipped" JSONB,
    "note" TEXT,
    "collectedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalIntelGridPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalIntelLedger" (
    "id" TEXT NOT NULL,
    "appRef" TEXT NOT NULL,
    "subjectRef" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountMicroUsd" INTEGER NOT NULL,
    "dataSource" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocalIntelLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LocalIntelSubject_appRef_subjectRef_key" ON "LocalIntelSubject"("appRef", "subjectRef");

-- CreateIndex
CREATE INDEX "LocalIntelRun_appRef_subjectRef_kind_createdAt_idx" ON "LocalIntelRun"("appRef", "subjectRef", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "LocalIntelRun_dataSource_createdAt_idx" ON "LocalIntelRun"("dataSource", "createdAt");

-- CreateIndex
CREATE INDEX "LocalIntelGridPoint_runId_state_idx" ON "LocalIntelGridPoint"("runId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "LocalIntelGridPoint_runId_correlationKey_key" ON "LocalIntelGridPoint"("runId", "correlationKey");

-- CreateIndex
CREATE INDEX "LocalIntelLedger_appRef_subjectRef_createdAt_idx" ON "LocalIntelLedger"("appRef", "subjectRef", "createdAt");

-- CreateIndex
CREATE INDEX "LocalIntelLedger_runId_idx" ON "LocalIntelLedger"("runId");

-- AddForeignKey
ALTER TABLE "LocalIntelGridPoint" ADD CONSTRAINT "LocalIntelGridPoint_runId_fkey" FOREIGN KEY ("runId") REFERENCES "LocalIntelRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalIntelLedger" ADD CONSTRAINT "LocalIntelLedger_runId_fkey" FOREIGN KEY ("runId") REFERENCES "LocalIntelRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

