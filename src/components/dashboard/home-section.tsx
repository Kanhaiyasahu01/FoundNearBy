import { CheckCircle2Icon } from "lucide-react";

/** A continuous line with the section name in the middle: ———— TO DO NOW ———— */
export function SectionDivider({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3" role="presentation">
      <span aria-hidden className="h-px flex-1 bg-ink/25" />
      <h2 className="shrink-0 font-display text-sm font-semibold uppercase tracking-wide text-brand-muted">{title}</h2>
      <span aria-hidden className="h-px flex-1 bg-ink/25" />
    </div>
  );
}

/** A labelled group on Home, so the page reads as a few clear parts instead of one long list of cards. */
export function HomeSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <SectionDivider title={title} />
      {hint ? <p className="px-1 text-center text-xs text-brand-muted">{hint}</p> : null}
      {children}
    </section>
  );
}

/** A part of Home that stays closed until the owner wants it: one plain row, no script. */
export function HomeFold({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-3xl border border-line bg-card px-4 py-1 sm:px-5">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-2">
        <span>
          <span className="block font-display text-base font-semibold text-ink">{title}</span>
          <span className="block text-xs text-brand-muted">{hint}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-ink underline group-open:hidden">Show</span>
        <span className="hidden shrink-0 text-sm font-semibold text-ink underline group-open:inline">Hide</span>
      </summary>
      <div className="space-y-3 pt-2 pb-3 xl:grid xl:grid-cols-2 xl:items-start xl:gap-4 xl:space-y-0 [&>section:only-child]:xl:col-span-2">{children}</div>
    </details>
  );
}

/** What to do now, said once at the top of the list: a count when something waits, a calm note when nothing does. */
export function NeedsYouHeadline({ count, locked }: { count: number; locked: boolean }) {
  if (count === 0) {
    return (
      <div className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4 sm:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lime/50 text-accent-ink">
          <CheckCircle2Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-display text-base font-semibold text-ink">You are all caught up</p>
          <p className="text-xs text-brand-muted">
            {locked
              ? "Nothing needs you right now. Verify your Google profile to let FoundNearBy start working."
              : "Nothing needs you right now. FoundNearBy is handling the rest and will tell you when it needs you."}
          </p>
        </div>
      </div>
    );
  }
  return (
    <p className="px-1 font-display text-lg font-semibold text-ink">
      {count === 1 ? "1 thing needs you" : `${count} things need you`}
    </p>
  );
}
