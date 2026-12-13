import { ClapperboardIcon } from "lucide-react";
import Link from "next/link";

/** "To do now": share the newest good review. The owner makes it; nothing is posted for them. */
export function PromoSuggestionCard({ stars, reviewer }: { stars: number; reviewer: string }) {
  return (
    <section aria-label="Share a good review" className="rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <ClapperboardIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-ink">
            {reviewer} gave you {stars}★
          </h3>
          <p className="mt-0.5 text-sm text-brand-muted">Turn it into a poster or a short video for WhatsApp and Instagram.</p>
        </div>
      </div>
      <Link
        href="/reviews/promo"
        className="mt-3 flex min-h-11 items-center justify-center rounded-full bg-lime px-5 text-sm font-semibold text-brand"
      >
        Make poster or video
      </Link>
    </section>
  );
}
