import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { VerifyFirstNote } from "@/components/business/verify-first-note";
import { inputClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { getWorkspace } from "@/server/business/access";
import { loadPlaceActions } from "@/server/placeactions/load";
import { proposePlaceActionLinkAction } from "@/server/placeactions/actions";

type Props = { error: string | undefined };

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-5 sm:p-8">
      <h2 className="font-display text-lg font-semibold text-ink">Booking and ordering buttons</h2>
      <p className="mt-1 text-sm text-brand-muted">
        Google can show a button on your Google profile, such as Book or Order online. It decides which buttons
        your business can have. Anything you add goes to you for approval first.
      </p>
      <div className="mt-5 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/** Reads the listing live, so it sits behind Suspense and never blocks the profile form. */
async function LinksBody({ error }: Props) {
  const business = (await getWorkspace())?.business ?? null;
  if (!business) return null;
  const view = await loadPlaceActions(business.id);

  if (view.status === "hidden") return null;
  if (view.status === "unverified") {
    return (
      <CardShell>
        <VerifyFirstNote what="you can add booking and ordering buttons here" />
      </CardShell>
    );
  }
  if (view.status === "failed") {
    return (
      <CardShell>
        <p className="text-sm text-brand-muted">{view.message}</p>
      </CardShell>
    );
  }

  return (
    <CardShell>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}

      {view.options.length === 0 ? (
        <p className="rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
          Google does not offer booking or ordering buttons for your business category right now. If that
          changes, you can add them here.
        </p>
      ) : (
        view.options.map((option) => (
          <div key={option.placeActionType} className="rounded-2xl border border-line px-4 py-4">
            <h3 className="text-sm font-semibold text-ink">{option.displayName}</h3>
            {option.links.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1.5">
                {option.links.map((link) => (
                  <li key={link.name} className="break-all text-xs text-brand-muted">
                    {link.uri}
                    {link.isPreferred ? " · main link" : ""}
                    {link.providerType === "AGGREGATOR_3P" ? " · added by a partner" : ""}
                  </li>
                ))}
              </ul>
            ) : null}
            <form action={proposePlaceActionLinkAction} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input type="hidden" name="placeActionType" value={option.placeActionType} />
              <label className="flex-1">
                <span className="sr-only">{`Link for ${option.displayName}`}</span>
                <input
                  name="uri"
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  placeholder="https://"
                  required
                  className={inputClass}
                />
              </label>
              <SubmitButton
                pendingLabel="Checking…"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
              >
                {option.links.length > 0 ? "Add another" : "Add link"}
              </SubmitButton>
            </form>
          </div>
        ))
      )}

      {view.other.length > 0 ? (
        <div className="rounded-2xl border border-line px-4 py-4">
          <h3 className="text-sm font-semibold text-ink">Other links on your Google profile</h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {view.other.map((link) => (
              <li key={link.name} className="break-all text-xs text-brand-muted">
                {link.uri}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </CardShell>
  );
}

/** Booking and ordering buttons for the listing: what Google offers, what is there, and a form to add one. */
export function GoogleLinksCard(props: Props) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <LinksBody {...props} />
    </Suspense>
  );
}
