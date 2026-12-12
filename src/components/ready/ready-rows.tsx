import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReadyRow } from "@/server/ready/ready-model";

const TIER_LABEL = { routine: "Routine", careful: "Check carefully" } as const;

/**
 * The rows of the "Ready for your OK" list. Each shows what it is, how much attention it needs, and
 * two lines of the REAL text, so the owner sees what they are about to approve. A row opens the
 * review queue at that item; after each decision the queue moves to the next waiting one.
 * With `locked` (listing not verified) rows are shown but not tappable: nothing can be approved yet.
 */
export function ReadyRows({ rows, locked = false }: { rows: readonly ReadyRow[]; locked?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => {
        const body = (
          <>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold text-ink">{row.title}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    row.tier === "careful" ? "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200" : "bg-paper-deep text-brand-muted"
                  }`}
                >
                  {TIER_LABEL[row.tier]}
                </span>
              </span>
              <span className="mt-0.5 line-clamp-2 text-xs text-brand-muted">{row.preview}</span>
            </span>
            {locked ? null : <ChevronRightIcon className="size-4 shrink-0 text-brand-muted" aria-hidden />}
          </>
        );
        return (
          <li key={row.id}>
            {locked ? (
              <div className="flex items-center gap-3 py-2.5">{body}</div>
            ) : (
              <Link
                href={`/actions/${row.id}?queue=1`}
                className="flex min-h-14 items-center gap-3 py-2.5 transition active:bg-lime/20"
              >
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
