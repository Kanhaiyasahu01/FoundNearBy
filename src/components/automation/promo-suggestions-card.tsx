import { ClapperboardIcon } from "lucide-react";
import Link from "next/link";
import { SwitchButton } from "@/components/ui/switch-button";
import { prisma } from "@/lib/prisma";
import { setAutomationAction } from "@/server/improvements/first-run-actions";

/** Automation page: the switch for poster and video suggestions. The caller has checked the session. */
export async function PromoSuggestionsCard({ businessId }: { businessId: string }) {
  const row = await prisma.business.findUnique({ where: { id: businessId }, select: { promoSuggestions: true } });
  const on = row?.promoSuggestions ?? false;
  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <ClapperboardIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Posters and videos</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            When a new 4 or 5 star review arrives, Home suggests making a poster or video from it. You make and share it;
            nothing is posted for you.
          </p>
          <Link href="/reviews/promo" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
            Make one now
          </Link>
        </div>
        <form action={setAutomationAction}>
          <input type="hidden" name="key" value="promos" />
          <input type="hidden" name="on" value={String(!on)} />
          <SwitchButton on={on} label="Posters and videos" />
        </form>
      </div>
    </section>
  );
}
