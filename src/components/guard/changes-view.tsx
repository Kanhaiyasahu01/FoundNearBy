import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import {
  acknowledgeAllChangesAction,
  acknowledgeChangeAction,
  addBackServicesAction,
  restoreCategoriesAction,
  setFieldWatchAction,
} from "@/server/guard/actions";
import {
  listListingChanges,
  type ListingChangeView,
} from "@/server/guard/changes";
import { GUARD_FIELD_LABEL, GUARD_FIELDS } from "@/server/guard/snapshot";
import { loadIgnoredFields } from "@/server/guard/watch";

const quietButton =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";
const linkButton =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-lime transition active:scale-[0.98]";

/** India first: show times in IST whatever the server's clock zone is. */
const WHEN = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/** Where the owner can act on a change, by field. FoundNearBy cannot edit name or address. */
function followUp(change: ListingChangeView): { href: string; label: string } | null {
  switch (change.field) {
    case "categories":
      return { href: "/tools/business#google-categories", label: "Review categories" };
    case "phone":
    case "website":
    case "description":
    case "hours":
    case "services":
      return { href: "/tools/business", label: "See your profile" };
    default:
      return null;
  }
}

function Value({ label, value }: { label: string; value: string | null }) {
  return (
    <p className="mt-1 whitespace-pre-line break-words text-sm text-ink">
      <span className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
        {label}{" "}
      </span>
      {value ?? <span className="text-brand-muted">Empty</span>}
    </p>
  );
}

function OpenChange({ change }: { change: ListingChangeView }) {
  const next = followUp(change);
  return (
    <li className="rounded-2xl border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-ink">{change.fieldLabel}</p>
        <p className="shrink-0 text-xs text-brand-muted">
          {WHEN.format(change.detectedAt)}
        </p>
      </div>
      <Value label="Was" value={change.before} />
      <Value label="Now" value={change.after} />
      <p className="mt-2 text-xs text-brand-muted">
        Changed outside FoundNearBy: by you or a manager on Google, an accepted
        customer suggestion, or Google itself.
      </p>
      {next === null ? (
        <p className="mt-2 text-xs text-brand-muted">
          FoundNearBy cannot edit this on Google. If it is wrong, change it in{" "}
          <a
            href="https://business.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            Google Business Profile
          </a>
          .
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {next ? (
          <Link href={next.href} className={linkButton}>
            {next.label}
          </Link>
        ) : null}
        {/* No "Keep this change": the sync already copied Google's new value into the profile
            (ADR 0031), so there is nothing left to keep. */}
        {change.canRestore && change.field === "categories" ? (
          <form action={restoreCategoriesAction}>
            <input type="hidden" name="changeId" value={change.id} />
            <SubmitButton pendingLabel="Preparing…" className={quietButton}>
              Put categories back
            </SubmitButton>
          </form>
        ) : null}
        {change.canRestore && change.field === "services" ? (
          <form action={addBackServicesAction}>
            <input type="hidden" name="changeId" value={change.id} />
            <SubmitButton pendingLabel="Adding…" className={quietButton}>
              Add back to my profile
            </SubmitButton>
          </form>
        ) : null}
        <form action={acknowledgeChangeAction}>
          <input type="hidden" name="changeId" value={change.id} />
          <SubmitButton pendingLabel="…" className={quietButton}>
            Got it
          </SubmitButton>
        </form>
      </div>
      {change.canRestore && change.field === "categories" ? (
        <p className="mt-2 text-xs text-brand-muted">
          &ldquo;Put categories back&rdquo; makes a change for you to approve first. It
          replaces any category change already waiting. Your main category is never
          changed here.
        </p>
      ) : null}
      {change.canRestore && change.field === "services" ? (
        <p className="mt-2 text-xs text-brand-muted">
          FoundNearBy cannot remove services on Google. &ldquo;Add back&rdquo; puts the
          missing ones in your profile, then suggests sending them to Google for you to
          approve.
        </p>
      ) : null}
    </li>
  );
}

function EarlierChange({ change }: { change: ListingChangeView }) {
  return (
    <li className="rounded-2xl border border-line px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink">{change.fieldLabel}</p>
        <p className="shrink-0 text-xs text-brand-muted">
          {WHEN.format(change.detectedAt)}
        </p>
      </div>
      <p className="mt-0.5 whitespace-pre-line break-words text-xs text-brand-muted">
        {change.before ?? "Empty"} → {change.after ?? "Empty"}
      </p>
      <p className="mt-1 text-xs text-brand-muted">
        {change.source === "FOUNDNEARBY"
          ? "Sent by FoundNearBy"
          : "Changed outside FoundNearBy · seen"}
      </p>
    </li>
  );
}

/**
 * "Changes on Google" (profile change guard, ADR 0028): what changed on the
 * listing since FoundNearBy last looked, and who made it as far as we can tell.
 * Read-only apart from "Got it", which only marks a change as seen. FoundNearBy
 * never reverts anything by itself.
 */
export async function ChangesView({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  const business = workspace?.business ?? null;
  if (needsOnboarding(workspace) || !business) redirect("/onboarding");

  const params = await searchParams;
  const count = (value: string | string[] | undefined) =>
    typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : null;
  const addedCount = count(params.added);
  const addedBack =
    addedCount !== null
      ? { added: addedCount, already: count(params.already) ?? 0, skipped: count(params.skipped) ?? 0 }
      : null;
  const error =
    typeof params.error === "string" ? params.error.slice(0, 200) : null;

  const [changes, ignoredFields] = await Promise.all([
    listListingChanges(business.id),
    loadIgnoredFields(business.id),
  ]);
  const ignored = new Set<string>(ignoredFields);
  const open = changes.filter((c) => c.status === "OPEN" && c.source === "OUTSIDE");
  const earlier = changes.filter((c) => !open.includes(c));

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Google profile"
        title="Changes on Google"
        description="We look at your Google profile every day and after you save. Google does not say who edited it, so anything FoundNearBy did not send is shown as outside FoundNearBy. We never change it back on our own."
      />

      {addedBack ? (
        <p
          role="status"
          className="mt-6 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          {addedBack.added > 0
            ? `Added ${addedBack.added} ${addedBack.added === 1 ? "service" : "services"} to your profile. We will suggest sending ${addedBack.added === 1 ? "it" : "them"} to Google next; you approve it first.`
            : addedBack.already > 0
              ? "Those services are already in your profile. A suggestion to send them to Google is waiting for you in Actions."
              : "Nothing could be added to your profile."}
          {addedBack.skipped > 0
            ? ` ${addedBack.skipped} could not be added (too long, or your profile is full).`
            : ""}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      {open.length > 0 ? (
        <section className="mt-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-ink">
              To look at ({open.length})
            </h2>
            {open.length > 1 ? (
              <form action={acknowledgeAllChangesAction}>
                <SubmitButton pendingLabel="…" className={quietButton}>
                  Got it, all
                </SubmitButton>
              </form>
            ) : null}
          </div>
          <ul className="mt-3 flex flex-col gap-3">
            {open.map((change) => (
              <OpenChange key={change.id} change={change} />
            ))}
          </ul>
        </section>
      ) : (
        <p className="mt-6 rounded-2xl border border-line bg-card px-4 py-6 text-center text-sm text-brand-muted">
          {changes.length === 0
            ? "No changes noticed yet. The first check only sets a starting point."
            : "Nothing new to look at. Your Google profile matches what we saw last time."}
        </p>
      )}

      {earlier.length > 0 ? (
        <section className="mt-8">
          <h2 className="font-display text-base font-semibold text-ink">Earlier</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {earlier.map((change) => (
              <EarlierChange key={change.id} change={change} />
            ))}
          </ul>
        </section>
      ) : null}

      <section id="watch" className="mt-8">
        <h2 className="font-display text-base font-semibold text-ink">What we watch</h2>
        <p className="mt-1 text-sm text-brand-muted">
          Ignoring a field stops alerts about it. We still note the change in the
          history, and FoundNearBy still keeps your profile in sync as before.
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {GUARD_FIELDS.map((field) => {
            const watched = !ignored.has(field);
            return (
              <li
                key={field}
                className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-line px-4 py-2"
              >
                <span className="text-sm font-medium text-ink">
                  {GUARD_FIELD_LABEL[field]}
                  <span className="ml-2 text-xs font-normal text-brand-muted">
                    {watched ? "Watching" : "Ignoring"}
                  </span>
                </span>
                <form action={setFieldWatchAction}>
                  <input type="hidden" name="field" value={field} />
                  <input type="hidden" name="watch" value={watched ? "0" : "1"} />
                  <SubmitButton pendingLabel="…" className={quietButton}>
                    {watched ? "Ignore" : "Watch"}
                  </SubmitButton>
                </form>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
