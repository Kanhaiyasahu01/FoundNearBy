CREATE TABLE "DemoListing" (
    "organizationId" TEXT NOT NULL,
    "state" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DemoListing_pkey" PRIMARY KEY ("organizationId")
);
ALTER TABLE "DemoListing" ADD CONSTRAINT "DemoListing_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
