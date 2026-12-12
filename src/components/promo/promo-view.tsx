import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PromoStudio } from "@/components/promo/promo-studio";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { guardrailPackFor } from "@/server/guardrails";
import { quoteOptions } from "@/server/promo/model";
import { loadPromo } from "@/server/promo/store";

/** The studio for one review. The business comes from the session, so another tenant's id is not found. */
export async function PromoView({ params }: { params: Promise<{ promoId: string }> }) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  const business = workspace?.business;
  if (!business) redirect("/onboarding");
  const promo = await loadPromo(business.id, (await params).promoId);
  if (!promo?.review.comment) notFound();

  const quotes = quoteOptions(promo.review.comment);
  const nameAllowed = guardrailPackFor(business.category) === "general";

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link href="/reviews/promo" className="text-sm font-semibold text-brand-muted">
        ← All reviews
      </Link>
      <h1 className="mt-3 font-display text-3xl text-ink">Poster and video</h1>
      <p className="mt-1 text-sm text-brand-muted">
        {promo.byAi ? "An AI model wrote the headline and caption." : "Written from a template."} The quoted line is the
        customer&apos;s own.
      </p>
      <PromoStudio
        headline={promo.headline}
        quote={promo.quote}
        quotes={quotes.includes(promo.quote) ? quotes : [promo.quote, ...quotes]}
        caption={promo.caption}
        businessName={business.name}
        place={business.location?.city ?? ""}
        stars={promo.review.starRating ?? 5}
        firstName={nameAllowed ? (promo.review.reviewerName?.split(" ")[0] ?? null) : null}
      />
    </div>
  );
}
