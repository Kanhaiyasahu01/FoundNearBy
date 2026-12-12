-- CreateEnum
CREATE TYPE "GbpListingVerification" AS ENUM ('VERIFIED', 'UNVERIFIED', 'UNKNOWN');

-- AlterTable
ALTER TABLE "ChannelProfile" ADD COLUMN     "listingVerification" "GbpListingVerification" NOT NULL DEFAULT 'UNKNOWN';
