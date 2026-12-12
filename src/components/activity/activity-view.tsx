import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { MarkActivitySeen } from "@/components/app/mark-activity-seen";
import { RecentActionRow } from "@/components/dashboard/recent-action-row";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { loadRecentActionsFeed } from "@/server/dashboard/recent-actions";

/**
 * Dedicated Activity page (top-bar bell target). Last 24 hours first, then
 * earlier. Visiting stamps the seen cookie so the bell badge clears.
 */
export async function ActivityView() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const feed = await loadRecentActionsFeed(workspace.business.id);
  const empty = feed.last24h.length === 0 && feed.earlier.length === 0;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <MarkActivitySeen />
      <PageIntro
        eyebrow="Activity"
        title="What’s been happening"
        description="Last 24 hours first, then earlier approvals, posts, and replies."
      />

      {empty ? (
        <p className="mt-8 rounded-2xl border border-dashed border-line bg-card px-4 py-8 text-center text-sm text-brand-muted">
          No actions yet. Approvals and sends will show up here.
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          <section className="rounded-3xl border border-line bg-card p-3 sm:p-4">
            <h2 className="px-2 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
              Last 24 hours
            </h2>
            {feed.last24h.length === 0 ? (
              <p className="mt-2 px-2 py-3 text-sm text-brand-muted">
                Nothing new in the last 24 hours.
              </p>
            ) : (
              <ul className="mt-1 flex flex-col">
                {feed.last24h.map((item) => (
                  <li key={item.id}>
                    <RecentActionRow item={item} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {feed.earlier.length > 0 ? (
            <section className="rounded-3xl border border-line bg-card p-3 sm:p-4">
              <h2 className="px-2 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
                Earlier
              </h2>
              <ul className="mt-1 flex flex-col">
                {feed.earlier.map((item) => (
                  <li key={item.id}>
                    <RecentActionRow item={item} dense />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}

      <p className="mt-6 text-center text-xs text-brand-muted">
        Full workboard lives under{" "}
        <Link href="/tools/actions" className="font-semibold text-ink underline">
          Actions
        </Link>
        .
      </p>
    </div>
  );
}
