-- Canonical weekly hours on the primary location (JSON GbpRegularHours shape).
ALTER TABLE "Location" ADD COLUMN "regularHours" JSONB;
