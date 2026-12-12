import { CheckIcon, HeartPulseIcon, MinusIcon } from "lucide-react";
import { InsightCard } from "@/components/dashboard/insight-card";
import type { ProfileHealth } from "@/server/health/profile-health";

type ProfileHealthCardProps = {
  health: ProfileHealth;
};

/**
 * Profile health as a rail card: the score plus the two most important failing
 * checks. The full list lives on the business profile (`/tools/business`), so
 * Home stays short.
 */
export function ProfileHealthCard({ health }: ProfileHealthCardProps) {
  const failing = health.checks.filter((c) => c.status === "fail");
  const soonCount = health.checks.filter((c) => c.status === "soon").length;

  return (
    <InsightCard
      icon={HeartPulseIcon}
      title="Profile health"
      caption={`${health.passCount} passing · ${health.failCount} to fix${
        soonCount > 0 ? ` · ${soonCount} soon` : ""
      }`}
      href="/tools/business"
    >
      <p className="font-display text-3xl font-semibold text-ink">
        {health.scorePercent}%
      </p>
      {failing.length === 0 ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-accent-ink">
          <CheckIcon className="size-3.5 shrink-0" />
          Solid on the checks we can run today.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {failing.slice(0, 2).map((check) => (
            <li
              key={check.id}
              className="flex items-center gap-1.5 text-xs text-brand-muted"
            >
              <MinusIcon className="size-3.5 shrink-0" />
              <span className="truncate">{check.title}</span>
            </li>
          ))}
        </ul>
      )}
    </InsightCard>
  );
}
