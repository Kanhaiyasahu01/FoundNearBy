import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { ReadyRows } from "@/components/ready/ready-rows";
import type { ReadyList } from "@/server/ready/ready";

/** Rows shown on Home; the full list is one tap away. */
const HOME_ROWS = 5;

/**
 * "Ready for your OK" on Home: what FoundNearBy prepared and is waiting for the owner, with the
 * real text. Shows nothing when nothing waits (an empty card is noise). The count is the same
 * number the Reviews and Tools tab badges add up to. While the listing is not verified, items are
 * listed as "ready after you verify" with no buttons, because nothing can be approved yet.
 */
export function ReadyCard({ list, locked }: { list: ReadyList; locked: boolean }) {
  if (list.total === 0) return null;
  const shown = list.rows.slice(0, HOME_ROWS);
  const first = list.rows[0];

  return (
    <section aria-label="Ready for your OK" className="min-w-0 max-w-full rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">Ready for your OK</h2>
          <p className="text-xs text-brand-muted">
            {locked
              ? `${list.total} prepared. You can approve them once your Google profile is verified.`
              : `${list.total} prepared by FoundNearBy. Nothing goes to Google until you approve.`}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-brand px-2.5 py-1 text-xs font-bold text-lime">{list.total}</span>
      </div>

      <div className="mt-2">
        <ReadyRows rows={shown} locked={locked} />
      </div>

      {locked || !first ? null : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            href={`/actions/${first.id}?queue=1`}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-sm font-semibold text-white transition active:scale-[0.97]"
          >
            Review one by one
            <ArrowRightIcon className="size-4" aria-hidden />
          </Link>
          {list.total > shown.length ? (
            <Link href="/tools/ready" className="text-sm font-semibold text-ink underline">
              See all {list.total}
            </Link>
          ) : null}
        </div>
      )}
    </section>
  );
}
