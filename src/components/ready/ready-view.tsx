import { ArrowRightIcon, CheckCircle2Icon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { ReadyRows } from "@/components/ready/ready-rows";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { readListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import { loadReadyList } from "@/server/ready/ready";

/**
 * "Ready for your OK" page (`/tools/ready`): everything FoundNearBy prepared that waits for the
 * owner, with the real text, and the way into the one-by-one review. It is also where the review
 * queue ends ("All caught up") after the last item is decided.
 */
export async function ReadyView() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");

  const [list, gate] = await Promise.all([
    loadReadyList(workspace.business.id),
    readListingVerificationGate(workspace.business.id),
  ]);
  const first = list.rows[0];

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <PageIntro
        eyebrow="Ready for your OK"
        title={list.total === 0 ? "All caught up" : `${list.total} waiting for you`}
        description={
          list.total === 0
            ? "Nothing is waiting. FoundNearBy prepares your next posts, replies and profile improvements and they appear here and on Home."
            : "FoundNearBy prepared these. Nothing goes to Google until you approve it."
        }
      />

      {list.total === 0 ? (
        <div className="flex items-start gap-3 rounded-3xl border border-line bg-card p-5">
          <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          <p className="text-sm text-ink">
            You have cleared everything for now. New drafts will show up on Home as soon as they are ready.
          </p>
        </div>
      ) : (
        <section className="rounded-3xl border border-line bg-card p-4 sm:p-5">
          <ReadyRows rows={list.rows} locked={gate.blocked} />
          {gate.blocked || !first ? (
            <p className="mt-3 rounded-2xl bg-paper-deep px-3.5 py-3 text-sm text-ink">
              Google has not shown your profile as verified yet. Verify it first, then you can approve these.
            </p>
          ) : (
            <Link
              href={`/actions/${first.id}?queue=1`}
              className="mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-sm font-semibold text-white transition active:scale-[0.97]"
            >
              Review one by one
              <ArrowRightIcon className="size-4" aria-hidden />
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
