-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'AGENCY', 'ADMIN');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'OWNER';
