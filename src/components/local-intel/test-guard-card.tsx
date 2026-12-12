import { formatMicroUsd } from "@/server/local-intel";
import type { GuardStatus } from "@/server/local-intel-app/load";

/**
 * Shown only while real scans are on. It puts every fence in view so nothing about the spending is hidden: the live balance
 * (read free just now), the test budget and how much is used, the biggest scan allowed, the reserve kept, and whether the
 * pause switch is on. Real spending can only happen inside these.
 */
export function TestGuardCard({ guard }: { guard: GuardStatus }) {
  const left = Math.max(0, guard.testBudgetMicroUsd - guard.testSpentMicroUsd);
  const rows: [string, string][] = [
    ["Account balance", guard.balanceMicroUsd === null ? "could not be read" : formatMicroUsd(guard.balanceMicroUsd)],
    ["Test budget used", `${formatMicroUsd(guard.testSpentMicroUsd)} of ${formatMicroUsd(guard.testBudgetMicroUsd)} (${formatMicroUsd(left)} left)`],
    ["Biggest real scan", `${guard.maxPointsPerScan} points`],
    ["Always kept in reserve", formatMicroUsd(guard.minBalanceMicroUsd)],
  ];
  return (
    <section aria-label="Real-test limits" className="mt-4 rounded-3xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
      <h2 className="text-sm font-semibold">Real data: your test limits</h2>
      <p className="mt-0.5 text-xs opacity-80">Scans on this screen spend real credit. These limits cannot be passed.</p>
      {guard.paused ? (
        <p role="status" className="mt-3 rounded-xl bg-amber-200 px-3 py-2 text-sm font-semibold dark:bg-amber-900">
          Real scans are paused. Nothing will be bought.
        </p>
      ) : null}
      {!guard.allowed ? (
        <p role="status" className="mt-3 rounded-xl bg-amber-200 px-3 py-2 text-sm font-semibold dark:bg-amber-900">
          This business is not on the list allowed for real test scans.
        </p>
      ) : null}
      <dl className="mt-3 grid gap-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="opacity-80">{label}</dt>
            <dd className="text-right font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
