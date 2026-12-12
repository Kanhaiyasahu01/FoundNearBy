-- Per-business autopilot settings + audit flag on actions.
ALTER TABLE "Business" ADD COLUMN "automationPolicy" JSONB;
ALTER TABLE "Action" ADD COLUMN "autoApproved" BOOLEAN NOT NULL DEFAULT false;
