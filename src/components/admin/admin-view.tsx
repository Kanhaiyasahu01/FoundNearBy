import Link from "next/link";
import { InfoCard } from "@/components/app/info-card";
import { PageIntro } from "@/components/app/page-intro";
import { countUsersByRole } from "@/server/admin/user-stats";
import { requireRole } from "@/server/auth/guards";
import { ROLE_LABELS, UserRole } from "@/server/auth/roles";

const ROLE_ORDER = [UserRole.OWNER, UserRole.AGENCY, UserRole.ADMIN] as const;

export async function AdminView() {
  await requireRole([UserRole.ADMIN]);
  const counts = await countUsersByRole();

  return (
    <>
      <PageIntro
        eyebrow="Admin"
        title="Admin console"
        description="Internal overview for the FoundNearBy team."
      />
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {ROLE_ORDER.map((role) => (
          <InfoCard
            key={role}
            title={`${counts[role]}`}
            description={`${ROLE_LABELS[role]} accounts`}
          />
        ))}
      </div>
      <Link
        href="/admin/jobs"
        className="mt-4 block rounded-3xl border border-line bg-card p-5 transition active:scale-[0.99] sm:p-6"
      >
        <h2 className="font-display text-lg font-semibold text-ink">Background jobs</h2>
        <p className="mt-2 text-sm text-brand-muted">
          Queue health, stuck work and failed jobs, with retry.
        </p>
      </Link>
    </>
  );
}
