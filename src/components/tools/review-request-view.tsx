import { ArrowLeftIcon, QrCodeIcon, StarIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { ReviewAskForm } from "@/components/tools/review-ask-form";
import { ReviewQrCard } from "@/components/tools/review-qr-card";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getOrCreateReviewRequestLink } from "@/server/reputation/review-request";

/**
 * Owner tool: ask customers for a Google review. Send a ready WhatsApp or SMS message, or share a QR
 * poster for the counter. Every link opens the business's Google review page (never localhost).
 * We count sends and clicks; we never invent reviews.
 */
export async function ReviewRequestView() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const link = await getOrCreateReviewRequestLink(workspace.business.id);
  const businessName = workspace.business.name;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Link href="/tools" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink">
        <ArrowLeftIcon className="size-4" />
        Tools
      </Link>

      <PageIntro
        eyebrow="Reputation"
        title="Ask for reviews"
        description="Recent reviews help you show up on Google and win customers. Ask a customer now, or put the QR at your counter."
      />

      {link.shareUrl ? (
        <>
          <section aria-labelledby="ask-now" className="rounded-3xl border border-line bg-card p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
                <StarIcon className="size-5" aria-hidden />
              </span>
              <div>
                <h2 id="ask-now" className="font-display text-lg font-semibold text-ink">
                  Ask a customer now
                </h2>
                <p className="mt-0.5 text-xs text-brand-muted">
                  Opens WhatsApp or SMS with the message ready. Their name and number are not saved.
                  {link.sentCount > 0 ? ` You have sent ${link.sentCount} ${link.sentCount === 1 ? "ask" : "asks"} so far.` : ""}
                </p>
              </div>
            </div>
            <div className="mt-4">
              <ReviewAskForm businessName={businessName} link={link.shareUrl} />
            </div>
          </section>

          <section aria-labelledby="qr-share" className="rounded-3xl border border-line bg-card p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
                <QrCodeIcon className="size-5" aria-hidden />
              </span>
              <div>
                <h2 id="qr-share" className="font-display text-lg font-semibold text-ink">
                  QR poster for your counter
                </h2>
                <p className="mt-0.5 text-xs text-brand-muted">
                  {link.clickCount === 0
                    ? "No scans or link opens yet."
                    : `${link.clickCount} link ${link.clickCount === 1 ? "open" : "opens"}${link.lastClickedAt ? `, last ${link.lastClickedAt.toLocaleDateString()}` : ""}.`}
                </p>
              </div>
            </div>
            <div className="mt-4">
              <ReviewQrCard url={link.shareUrl} businessName={businessName} />
            </div>
          </section>
        </>
      ) : (
        <p role="status" className="rounded-2xl border border-line bg-card px-4 py-5 text-sm text-brand-muted">
          Your review link is not available until Google returns a place id for your Google profile. Re-check Google from Account, then open this page
          again.
        </p>
      )}
    </div>
  );
}
