import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

type WizardShellProps = {
  stepNumber: number;
  totalSteps: number;
  title: string;
  description: string;
  error?: string;
  backHref?: string;
  children: ReactNode;
};

/**
 * Frame shared by every wizard step. App-like on phones: back arrow + step
 * counter on one row, a segmented progress bar, and the questions sit directly
 * on the page (no card chrome). From sm up they return to a card.
 */
export function WizardShell({
  stepNumber,
  totalSteps,
  title,
  description,
  error,
  backHref,
  children,
}: WizardShellProps) {
  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="flex h-11 items-center justify-between">
        {backHref ? (
          <Link
            href={backHref}
            aria-label="Back"
            className="-ml-2 flex size-11 items-center justify-center rounded-full text-ink transition active:bg-paper-deep"
          >
            <ArrowLeftIcon className="size-5" />
          </Link>
        ) : (
          <span aria-hidden className="size-11" />
        )}
        <span className="text-xs font-semibold text-brand-muted">
          Step {stepNumber} of {totalSteps} · about a minute
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={totalSteps}
        aria-valuenow={stepNumber}
        className="mt-1 flex gap-1.5"
      >
        {Array.from({ length: totalSteps }, (_, index) => (
          <span
            key={index}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              index < stepNumber ? "bg-brand" : "bg-paper-deep"
            }`}
          />
        ))}
      </div>

      <div className="mt-6 sm:mt-8 sm:rounded-3xl sm:border sm:border-line sm:bg-card sm:p-8 sm:shadow-sm">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {title}
        </h1>
        <p className="mt-2 text-sm text-brand-muted">{description}</p>

        {error ? (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
