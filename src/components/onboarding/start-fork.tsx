import { MapPinIcon, PencilLineIcon } from "lucide-react";
import Link from "next/link";
import { HelpButton } from "@/components/onboarding/help-button";
import { SubmitButton } from "@/components/ui/submit-button";
import { startGoogleImportAction } from "@/server/business/actions";

type StartForkProps = {
  /** The active GBP provider's public facts, or null when connecting is not available. */
  importProvider: { displayName: string; isSandbox: boolean } | null;
  error?: string;
};

const cardClass =
  "flex min-h-24 w-full items-center gap-4 rounded-3xl border border-line bg-card p-5 text-left transition active:bg-lime/30";

/**
 * First screen after sign-in for a new owner: connect Google, or continue by
 * entering details. Connecting is only offered when a GBP provider is
 * configured (fails closed); otherwise it is shown as unavailable so manual
 * entry always stands on its own. Test backends are labelled as such, decided
 * by the provider's own `isSandbox` flag, never by which provider it is.
 */
export function StartFork({ importProvider, error }: StartForkProps) {
  const canImport = importProvider !== null;

  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        Connect your Google Business Profile
      </h1>
      <p className="mt-2 text-sm text-brand-muted">
        We read your Google profile and keep it in step. Nothing changes on Google until
        you approve it.
      </p>

      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      <ul className="mt-6 flex flex-col gap-3">
        <li>
          {canImport ? (
            <form action={startGoogleImportAction}>
              <SubmitButton pendingLabel="Connecting…" className={cardClass}>
                <ImportCardBody
                  title="Continue with Google"
                  badge="One click"
                  description="Pick your business and we set everything up from your Google profile. Takes about a minute."
                  note={
                    importProvider.isSandbox
                      ? `Using ${importProvider.displayName}`
                      : undefined
                  }
                />
              </SubmitButton>
            </form>
          ) : (
            <div aria-disabled className={`${cardClass} opacity-70`}>
              <ImportCardBody
                title="Continue with Google"
                badge="Soon"
                description="Available once Google approves FoundNearBy. Enter your details for now."
              />
            </div>
          )}
        </li>
      </ul>

      <Link
        href="/onboarding?path=manual"
        className="mt-5 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-brand-muted"
      >
        <PencilLineIcon className="size-4" />
        No Google profile yet? Enter your details instead
      </Link>
      <HelpButton />
    </div>
  );
}

function ImportCardBody({
  title,
  badge,
  description,
  note,
}: {
  title: string;
  badge: string;
  description: string;
  note?: string;
}) {
  return (
    <>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-lime/50 text-accent-ink">
        <MapPinIcon className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-base font-semibold text-ink">
          {title}
          <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-lime">
            {badge}
          </span>
        </span>
        <span className="mt-0.5 block text-sm text-brand-muted">{description}</span>
        {note ? (
          <span className="mt-1 block text-xs font-medium text-brand-muted">
            {note}
          </span>
        ) : null}
      </span>
    </>
  );
}
