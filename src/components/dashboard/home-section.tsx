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
