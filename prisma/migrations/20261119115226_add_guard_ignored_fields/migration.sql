-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "guardIgnoredFields" TEXT[] DEFAULT ARRAY[]::TEXT[];
