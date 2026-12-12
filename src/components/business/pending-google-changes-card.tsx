import Link from "next/link";
import { Suspense } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import {
  approveActionAction,
  dismissActionAction,
} from "@/server/actions/actions";
import { listPendingProfileChanges } from "@/server/actions/pending-profile";
import { displayFieldValue, GBP_FIELD_LABEL } from "@/server/actions/payload";
import { getWorkspace } from "@/server/business/access";
import { loadListingVerificationGate } from "@/server/channels/gbp/listing-verification";

/** Where the one-tap buttons come back to, so the owner stays on this page. */
const RETURN_TO = "/tools/business";

type Props = {
  /** True just after the owner saved: Google is being compared in the background. */
  checking: boolean;
};

const sendButton =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-lime transition active:scale-[0.98] disabled:opacity-60";
const quietButton =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";

/** Services, categories and attributes need ticks or a closer look, so they open the full screen. */
function needsFullScreen(field: string): boolean {
  return field === "services" || field === "categories" || field === "attributes";
}

/**
 * "Ready to send to Google": changes waiting after the owner edited their
 * profile. The owner's own edit is the intent, so sending it is ONE tap here
 * (ADR 0027); nothing is sent until they tap, and the tap goes through the same
 * approval, apply and read-back path as everything else. Services and categories
 * link to their own screen. DB-only reads, in a Suspense leaf, so the profile form
 * never waits for it.
 */
async function PendingBody({ checking }: Props) {
  const workspace = await getWorkspace();
  const business = workspace?.business ?? null;
  const linked = business?.location?.channels.some(
    (c) => c.channel === "GOOGLE_BUSINESS_PROFILE" && c.status === "CONNECTED"
  );
  if (!business || !linked) return null;

  const [pending, gate] = await Promise.all([
    listPendingProfileChanges(business.id),
    loadListingVerificationGate(business.id),
  ]);

  if (pending.length === 0) {
    if (!checking) return null;
    // Just saved: the comparison runs in the background, so look again shortly.
    return (
      <section
        role="status"
        className="rounded-3xl border border-line bg-card p-5 text-sm text-brand-muted"
      >
        <AutoRefresh active intervalMs={2000} maxTicks={8} />
        Checking your Google profile for changes to send. If nothing appears,
        Google already matches your profile.
      </section>
    );
  }

  return (
    <section
      id="send-to-google"
      className="rounded-3xl border-2 border-ink bg-card p-5 sm:p-8"
    >
      <h2 className="font-display text-lg font-semibold text-ink">
        Ready to send to Google
      </h2>
      <p className="mt-1 text-sm text-brand-muted">
        Nothing is sent until you tap. We confirm each change by reading it back
        from Google.
      </p>
      {gate.blocked ? (
        <p className="mt-3 rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          Google needs your profile verified before changes can be sent.{" "}
          <Link href="/actions" className="underline">
            See how
          </Link>
        </p>
      ) : null}

      <ul className="mt-4 flex flex-col gap-3">
        {pending.map((change) => (
          <li key={change.id} className="rounded-2xl border border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">
              {GBP_FIELD_LABEL[change.field]}
            </p>
            {change.current !== null ? (
              <p className="mt-1 whitespace-pre-line text-xs text-brand-muted">
                On Google now: {displayFieldValue(change.field, change.current)}
              </p>
            ) : (
              <p className="mt-1 text-xs text-brand-muted">Not set on Google yet.</p>
            )}
            <p className="mt-1 whitespace-pre-line text-sm text-ink">
              {change.field === "services" ||
              change.field === "categories" ||
              change.field === "attributes"
                ? "New: "
                : "Your profile: "}
              {displayFieldValue(change.field, change.value)}
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              {needsFullScreen(change.field) ? (
                <Link href={`/actions/${change.id}`} className={sendButton}>
                  Review and send
                </Link>
              ) : gate.blocked ? null : (
                <form action={approveActionAction}>
                  <input type="hidden" name="actionId" value={change.id} />
                  <input type="hidden" name="next" value={`${RETURN_TO}?sent=1`} />
                  <SubmitButton pendingLabel="Sending…" className={sendButton}>
                    Send to Google
                  </SubmitButton>
                </form>
              )}
              <form action={dismissActionAction}>
                <input type="hidden" name="actionId" value={change.id} />
                <input type="hidden" name="next" value={RETURN_TO} />
                <SubmitButton pendingLabel="…" className={quietButton}>
                  Not now
                </SubmitButton>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PendingGoogleChangesCard(props: Props) {
  return (
    <Suspense fallback={null}>
      <PendingBody {...props} />
    </Suspense>
  );
}
