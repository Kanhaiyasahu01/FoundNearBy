import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Shared input styling so the wizard and profile editor look identical. */
export const inputClass =
  "h-12 w-full rounded-xl border border-line bg-card px-4 text-base text-ink outline-none transition placeholder:text-brand-muted/70 focus:border-ink focus:ring-2 focus:ring-lime";

/** Primary pill button used for every form submit. Full-width on phones (thumb zone). */
export const primaryButtonClass =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-7 text-sm font-semibold text-lime transition hover:bg-brand-soft active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:min-w-44";

type FieldProps = {
  label: string;
  htmlFor: string;
  hint?: string;
  optional?: boolean;
  /** Small provenance tag next to the label, e.g. "From Google". */
  badge?: string;
  children: ReactNode;
  className?: string;
};

/** Label + control + hint. Server component: static markup, no JS needed. */
export function Field({
  label,
  htmlFor,
  hint,
  optional = false,
  badge,
  children,
  className,
}: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label
        htmlFor={htmlFor}
        className="flex items-baseline gap-2 text-sm font-semibold text-ink"
      >
        {label}
        {optional ? (
          <span className="text-xs font-medium text-brand-muted">Optional</span>
        ) : null}
        {badge ? (
          <span className="rounded-full bg-lime/50 px-2 py-0.5 text-[11px] font-semibold text-accent-ink">
            {badge}
          </span>
        ) : null}
      </label>
      {children}
      {hint ? <p className="text-xs text-brand-muted">{hint}</p> : null}
    </div>
  );
}
