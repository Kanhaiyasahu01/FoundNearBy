import { Building2Icon, ChevronRightIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { switchBusinessAction } from "@/server/business/actions";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { loadLocationsOverview } from "@/server/business/overview";
import { getGbpProvider } from "@/server/channels/gbp/factory";

type BusinessesViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/** Small non-negative count from our own redirect; anything else is ignored. */
function readCount(value: string | string[] | undefined): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : 0;
  return Number.isFinite(n) && n > 0 && n <= 999 ? n : 0;
}

const GOOGLE_LABEL = {
  "not-linked": "Not on Google yet",
  connected: "Google linked",
  verified: "Google verified",
  unverified: "Google: verify profile",
} as const;

/**
 * A leading competitor Businesses list: switch active location and add another under the org.
 */
export async function BusinessesView({ searchParams }: BusinessesViewProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");

  const activeId = workspace.business?.id ?? null;
  const params = (await searchParams) ?? {};
  const added = readCount(params.added);
  const details = readCount(params.details);
  const skipped = readCount(params.skipped);
  const showNotice = added + details + skipped > 0;
  const error =
    typeof params.error === "string" ? params.error.slice(0, 200) : null;
  const overview = await loadLocationsOverview(
    workspace.businesses.map((item) => item.id)
  );
  const googleOn = getGbpProvider() !== null;
  const totals = [...overview.values()].reduce(
    (sum, entry) => ({
      reviews: sum.reviews + entry.unansweredReviews,
      approvals: sum.approvals + entry.awaitingApproval,
    }),
    { reviews: 0, approvals: 0 }
  );

  /** Overview line under a business name: what needs the owner, if anything. */
  function statusLine(id: string): string {
    const entry = overview.get(id);
    if (!entry) return "";
    const parts = [
      entry.awaitingApproval > 0
        ? `${entry.awaitingApproval} to approve`
        : null,
      entry.unansweredReviews > 0
        ? `${entry.unansweredReviews} review${entry.unansweredReviews === 1 ? "" : "s"} to reply`
        : null,
      GOOGLE_LABEL[entry.google],
    ].filter(Boolean);
    return parts.join(" · ");
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Businesses"
        title="Your locations"
        description="Switch which business FoundNearBy is working on. Each has its own profile, Actions, and automation."
      />

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
        >
          {error}
        </p>
      ) : null}

      {showNotice ? (
        <p
          role="status"
          className="mt-4 rounded-xl bg-lime/30 px-4 py-3 text-sm font-medium text-ink"
        >
          {added > 0
            ? `Added ${added} location${added === 1 ? "" : "s"}. `
            : "Nothing new was added. "}
          {details > 0
            ? `${details} need${details === 1 ? "s" : ""} a few details first: use Add from Google, then Review first. `
            : ""}
          {skipped > 0
            ? `${skipped} skipped (already added, linked elsewhere, or over the limit).`
            : ""}
        </p>
      ) : null}

      {workspace.businesses.length > 1 ? (
        <p className="mt-4 text-sm text-brand-muted">
          All locations: {totals.approvals} to approve · {totals.reviews} review
          {totals.reviews === 1 ? "" : "s"} to reply
        </p>
      ) : null}

      <ul className="mt-6 flex flex-col gap-2.5">
        {workspace.businesses.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id}>
              {active ? (
                <div className="flex min-h-16 items-center gap-3 rounded-2xl border border-ink bg-lime/30 px-4 py-3">
                  <Building2Icon className="size-5 shrink-0 text-accent-ink" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">
                      {item.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-brand-muted">
                      {item.category || "No category yet"} · Active
                    </span>
                    <span className="mt-0.5 block text-xs text-brand-muted">
                      {statusLine(item.id)}
                    </span>
                  </span>
                </div>
              ) : (
                <form action={switchBusinessAction}>
                  <input type="hidden" name="businessId" value={item.id} />
                  <input type="hidden" name="next" value="/dashboard" />
                  <button
                    type="submit"
                    className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-left transition active:bg-lime/30"
                  >
                    <Building2Icon className="size-5 shrink-0 text-brand-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink">
                        {item.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-brand-muted">
                        {item.category || "No category yet"} · Tap to switch
                      </span>
                      <span className="mt-0.5 block text-xs text-brand-muted">
                        {statusLine(item.id)}
                      </span>
                    </span>
                    <ChevronRightIcon className="size-5 shrink-0 text-brand-muted" />
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      {workspace.businesses.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-line bg-card px-4 py-6 text-center text-sm text-brand-muted">
          No businesses yet. Finish onboarding or add one below.
        </p>
      ) : null}

      {googleOn ? (
        <Link
          href="/connect-google?add=1"
          className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98]"
        >
          <PlusIcon className="size-4" />
          Add from Google
        </Link>
      ) : null}

      <Link
        href="/businesses/new"
        className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-7 text-sm font-semibold text-lime transition active:scale-[0.98]"
      >
        <PlusIcon className="size-4" />
        Add another business
      </Link>
    </div>
  );
}
