-- CreateTable
CREATE TABLE "LocalIntelBasemap" (
    "id" TEXT NOT NULL,
    "appRef" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "svg" TEXT NOT NULL,
    "attribution" TEXT NOT NULL,
    "attributionUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocalIntelBasemap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LocalIntelBasemap_appRef_key_key" ON "LocalIntelBasemap"("appRef", "key");
