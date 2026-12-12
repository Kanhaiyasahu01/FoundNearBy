-- One external listing belongs to exactly one location: the atomic guard behind
-- "already linked to another workspace". NULL external ids never collide.

-- DropIndex
DROP INDEX "ChannelProfile_externalId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "ChannelProfile_channel_externalId_key" ON "ChannelProfile"("channel", "externalId");
