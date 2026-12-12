ALTER TABLE "OrgSubscription" RENAME COLUMN "stripeCustomerId" TO "customerId";
ALTER TABLE "OrgSubscription" ALTER COLUMN "customerId" DROP NOT NULL;
ALTER TABLE "OrgSubscription" RENAME COLUMN "stripeSubscriptionId" TO "subscriptionId";
ALTER INDEX "OrgSubscription_stripeSubscriptionId_key" RENAME TO "OrgSubscription_subscriptionId_key";
-- Rows written before this migration can only have come from Stripe.
ALTER TABLE "OrgSubscription" ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'stripe';
ALTER TABLE "OrgSubscription" ALTER COLUMN "provider" DROP DEFAULT;
