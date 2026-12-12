-- Owner review of autopilot sends (badge / Agent activity inbox).
ALTER TABLE "Action" ADD COLUMN "ownerAcknowledgedAt" TIMESTAMP(3);

CREATE INDEX "Action_businessId_autoApproved_ownerAcknowledgedAt_idx" ON "Action"("businessId", "autoApproved", "ownerAcknowledgedAt");
