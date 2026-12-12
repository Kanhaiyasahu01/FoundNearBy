import { BadgeCheckIcon, ExternalLinkIcon, RefreshCwIcon, ShieldAlertIcon } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { startGoogleImportAction } from "@/server/business/actions";
import type { ListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import { refreshListingVerificationAction } from "@/server/channels/gbp/listing-verification-actions";
import { verifyCue, type VerifyCue } from "@/server/channels/gbp/verify-cue";

type VerifyListingBannerProps = {
  gate: ListingVerificationGate;
  /** Optional flash from `?verify=` after a refresh attempt. */
  flash?: "still" | "ok" | "error" | "reconnect" | null;
  /** Compact Account strip vs full Home / Action card. */
  variant?: "card" | "inline";
  /** The state-specific cue (read live from Google); the common wording when omitted. */
  cue?: VerifyCue | null;
};

/**
 * The "verify first" step, shown at the top of Home while Google reports the connected listing as
 * not in good standing. Google features are paused server-side (`googleAccess`); this explains
 * why and what to do for the listing's exact state, in red because it is the first step.
 */
export function VerifyListingBanner({
  gate,
  flash,
  variant = "card",
  cue,
}: VerifyListingBannerProps) {
  if (flash === "reconnect") {
    return (
      <section
        id="google-listing"
        role="status"
        className="rounded-3xl border !border-red-300 !bg-red-50 px-4 py-4 dark:!border-red-900 dark:!bg-red-950/30"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-600 text-white">
            <ShieldAlertIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold text-ink">
              Google is not connected
            </h2>
            <p className="mt-0.5 text-sm text-ink/80">
              FoundNearBy has lost its link to your Google account, so it cannot read your
              Google profile&apos;s status. Reconnect Google, then check again.
            </p>
            {/* Straight into Google's consent screen (one tap), not an extra page first. */}
            <form action={startGoogleImportAction} className="mt-4">
              <SubmitButton
                pendingLabel="Opening Google…"
                className="inline-flex h-12 min-h-11 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-lime transition active:scale-[0.98] disabled:opacity-60 sm:w-auto"
              >
                Reconnect Google
              </SubmitButton>
            </form>
          </div>
        </div>
      </section>
    );
  }

  if (!gate.blocked && flash !== "ok" && flash !== "error" && flash !== "still") {
    return null;
  }

  if (flash === "ok" && !gate.blocked) {
    return (
      <section className="rounded-3xl border border-lime/60 bg-lime/20 px-4 py-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lime/60 text-accent-ink">
            <BadgeCheckIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-ink">
              Profile verified
            </h2>
            <p className="mt-0.5 text-sm text-brand-muted">
              Google shows this profile as verified. Posts, replies, and profile
              updates can go live smoothly again.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (!gate.blocked) return null;

  // The state-specific words (needs verification, code pending, under review, duplicate,
  // suspended, disabled); without a live state the common "needs verification" words are used.
  const resolved = cue ?? verifyCue(gate, null);
  if (!resolved) return null;
  const { heading, advice, action, href, tone } = resolved;

  const shell =
    variant === "inline"
      ? "rounded-3xl border border-line bg-card px-4 py-4"
      : "rounded-3xl border border-line bg-card px-4 py-4 shadow-[0_1px_0_rgba(0,0,0,0.03)]";

  return (
    <section
      id="google-listing"
      role="status"
      className={`${shell} ${tone === "red" ? "!border-red-300 !bg-red-50 dark:!border-red-900 dark:!bg-red-950/30" : ""}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-full ${tone === "red" ? "bg-red-600 text-white" : "bg-amber-100 text-amber-800"}`}
        >
          <ShieldAlertIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-semibold text-ink">{heading}</h2>
          <p className="mt-0.5 text-sm text-ink/80">{advice}</p>
          <p className="mt-2 text-xs text-brand-muted">
            Until then FoundNearBy pauses everything that uses Google: posts, replies, photos,
            profile updates and performance. Tools that do not need Google keep working.
          </p>
          {flash === "still" ? (
            <p className="mt-2 text-xs font-medium text-ink">
              Google still shows unverified. Finish verification there, then check
              again.
            </p>
          ) : null}
          {flash === "error" ? (
            <p className="mt-2 text-xs font-medium text-ink">
              Could not refresh status from Google. Try again in a moment.
            </p>
          ) : null}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-lime transition active:scale-[0.98]"
            >
              {action}
              <ExternalLinkIcon className="size-4" aria-hidden />
            </a>
            <form action={refreshListingVerificationAction} className="flex-1">
              <SubmitButton
                pendingLabel="Checking…"
                className="inline-flex h-12 min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-paper px-5 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
              >
                <RefreshCwIcon className="size-4" aria-hidden />
                Check again
              </SubmitButton>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
