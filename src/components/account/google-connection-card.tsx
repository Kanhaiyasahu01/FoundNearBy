import { PlugZapIcon } from "lucide-react";
import Link from "next/link";
import { VerifyListingBanner } from "@/components/business/verify-listing-banner";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { disconnectGoogleAction } from "@/server/business/gbp-actions";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { loadListingVerificationGate } from "@/server/channels/gbp/listing-verification";

const rowClass =
  "flex min-h-14 w-full items-center justify-center rounded-2xl border border-line bg-card px-4 text-sm font-semibold transition active:bg-lime/30 disabled:opacity-60";

/** Same footprint as the loaded card so the Account screen does not shift. */
export function GoogleConnectionCardSkeleton() {
  return <div className="h-[8.25rem] animate-pulse rounded-3xl border border-line bg-card" />;
}

/**
 * Account: shows whether this workspace has given Google access and lets the
 * owner withdraw it. Renders nothing when GBP is off or the provider needs no
 * owner grant (a server-wide sandbox token or offline data), so the card only
 * appears where connecting is a real choice. Status comes from the provider
 * (never a provider-id check), and the disconnect itself is a server action
 * that re-authorizes on the server.
 *
 * When the real-Google listing is unverified, a calm setup cue (count 1) sits
 * above the connection details so owners see it after login without an alarm UI.
 */
export async function GoogleConnectionCard() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const provider = getGbpProvider();
  const workspace = await getWorkspace();
  if (!provider || !workspace) return null;

  const status = await provider.grantStatus({
    organizationId: workspace.organizationId,
  });
  if (status === "managed") return null;

  const connected = status === "connected";
  const listingGate = workspace.business
    ? await loadListingVerificationGate(workspace.business.id)
    : null;
  const needsVerify = Boolean(connected && listingGate?.blocked);

  return (
    <div className="flex flex-col gap-3">
      {needsVerify && listingGate ? (
        <VerifyListingBanner gate={listingGate} variant="inline" />
      ) : null}

      <section className="flex flex-col gap-4 rounded-3xl border border-line bg-card p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink"
          >
            <PlugZapIcon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">{provider.displayName}</h2>
              {needsVerify ? (
                <span
                  className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-brand px-2 text-xs font-semibold text-lime"
                  title="1 setup step for smooth Google updates"
                >
                  1
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-sm text-brand-muted">
              {connected
                ? "Connected. FoundNearBy can read your Google profile. It never changes anything on Google without your approval."
                : "Not connected. Connect to import your Google profile."}
            </p>
            {connected && listingGate?.verification === "VERIFIED" ? (
              <p className="mt-1 text-xs font-semibold text-accent-ink">
                Profile verified on Google
              </p>
            ) : null}
            {connected && listingGate?.verification === "UNKNOWN" ? (
              <p className="mt-1 text-xs text-brand-muted">
                Verification status updates when Pilot runs or you check Google.
              </p>
            ) : null}
            {needsVerify ? (
              <p className="mt-1 text-xs font-medium text-ink">
                1 setup step left for smooth posts, replies, and updates.
              </p>
            ) : null}
          </div>
        </div>
        {connected ? (
          <form action={disconnectGoogleAction}>
            <SubmitButton
              pendingLabel="Disconnecting…"
              className={`${rowClass} text-destructive active:bg-red-50 dark:active:bg-red-950/50`}
            >
              Disconnect Google
            </SubmitButton>
          </form>
        ) : (
          <Link href="/connect-google" className={`${rowClass} text-ink`}>
            Connect Google
          </Link>
        )}
      </section>
    </div>
  );
}
