import { TrendingUpIcon } from "lucide-react";
import Link from "next/link";
import type { SinceProgress } from "@/server/optimization/findings-model";

/** "26 Nov": the date the first scored check was made. */
function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

type SinceCardProps = {
  progress: SinceProgress;
  /** On Home it links to the full report; inside the report it does not. */
  linkToReport?: boolean;
};

/**
 * Real before and after: the score at the first check against now, and the checks that failed then
 * and pass now. It says what changed and when it started; it never claims a fix caused more calls.
 */
export function SinceCard({ progress, linkToReport = false }: SinceCardProps) {
  const { since, fromScore, toScore, delta, fixed, fixedTitles } = progress;
  return (
    <section aria-label="Since your first check" className="rounded-3xl border border-line bg-lime/20 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/60 text-accent-ink">
          <TrendingUpIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-ink">Since your first check on {shortDate(since)}</h2>
          {toScore !== null && delta !== null ? (
            <p className="mt-1 text-sm text-ink">
              Score <span className="font-semibold">{fromScore}</span> to <span className="font-semibold">{toScore}</span>
              {delta !== 0 ? ` (${delta > 0 ? "+" : "−"}${Math.abs(delta)} points)` : ""}.
            </p>
          ) : null}
          {fixed > 0 ? (
            <p className="mt-1 text-sm text-ink">
              {fixed} {fixed === 1 ? "issue" : "issues"} fixed: {fixedTitles.join(", ")}
              {fixed > fixedTitles.length ? " and more" : ""}.
            </p>
          ) : null}
          {linkToReport ? (
            <Link href="/findings" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
              See your findings
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
