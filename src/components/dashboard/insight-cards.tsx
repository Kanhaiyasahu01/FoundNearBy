import {
  CheckCircle2Icon,
  ChartNoAxesColumnIncreasingIcon,
  HistoryIcon,
  SparklesIcon,
} from "lucide-react";
import Link from "next/link";
import { InsightCard } from "@/components/dashboard/insight-card";

/** Rail cards show only the first few rows; the linked page has the rest. */
const ROW_LIMIT = 2;

export type NextStepRow = {
  id: string;
  title: string;
  detail: string;
  /** `null` = planned, not actionable yet (rendered muted, no link). */
  href: string | null;
};

/**
 * Audit entry as a rail card. Label/hint are computed by the server loader so
 * the card never claims a score the latest audit does not have.
 */
export function AuditInsightCard({
  label,
  hint,
  href,
}: {
  label: string;
  hint: string;
  href: string;
}) {
  return (
    <InsightCard
      icon={ChartNoAxesColumnIncreasingIcon}
      title="Free audit"
      caption="Profile, contact and website"
      href={href}
    >
      <p className="text-sm font-semibold text-ink">{label}</p>
      <p className="mt-1 text-xs text-brand-muted">{hint}</p>
    </InsightCard>
  );
}

/**
 * Top optimization / profile-strength steps, or a short all-good line. Takes
 * the full ranked list: shows the first few and a "+N more" count so nothing is
 * hidden silently. The card opens the first actionable step.
 */
export function NextStepsInsightCard({
  rows,
}: {
  rows: readonly NextStepRow[];
}) {
  const firstHref = rows.find((row) => row.href !== null)?.href ?? undefined;

  return (
    <InsightCard
      icon={SparklesIcon}
      title="Next steps"
      caption={rows.length > 0 ? "Make your profile stronger" : undefined}
      href={firstHref}
    >
      {rows.length === 0 ? (
        <p className="text-sm font-medium text-accent-ink">
          Your profile looks solid. Nice work.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.slice(0, ROW_LIMIT).map((row) => (
            <li key={row.id}>
              <p className="line-clamp-2 text-xs font-semibold text-ink">
                {row.title}
              </p>
              {row.href === null ? (
                <span className="mt-0.5 inline-block rounded-full bg-paper-deep px-2 py-0.5 text-[10px] font-semibold text-brand-muted">
                  Soon
                </span>
              ) : null}
            </li>
          ))}
          {rows.length > ROW_LIMIT ? (
            <li className="text-xs font-semibold text-brand-muted">
              +{rows.length - ROW_LIMIT} more
            </li>
          ) : null}
        </ul>
      )}
    </InsightCard>
  );
}

export type RecentRow = {
  id: string;
  title: string;
  statusLabel: string;
  autoApproved: boolean;
};

/**
 * Last few agent/owner actions. Rows are individual links, so this card is not
 * itself a link (no nested anchors); the header link goes to the full feed.
 */
export function RecentInsightCard({ rows }: { rows: readonly RecentRow[] }) {
  return (
    <InsightCard icon={HistoryIcon} title="Recent automations" caption="Latest actions">
      {rows.length === 0 ? (
        <p className="text-xs text-brand-muted">
          Nothing automated yet. Check reviews or your Google profile.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {rows.slice(0, 3).map((row) => (
            <li key={row.id}>
              <Link
                href={`/actions/${row.id}`}
                className="flex min-h-9 items-center gap-2 rounded-xl px-1 py-1 active:bg-lime/30 lg:hover:bg-paper-deep"
              >
                <CheckCircle2Icon className="size-4 shrink-0 text-accent-ink" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-ink">
                    {row.title}
                  </span>
                  <span className="block truncate text-[11px] text-brand-muted">
                    {row.statusLabel}
                    {row.autoApproved ? " · Autopilot" : ""}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </InsightCard>
  );
}
