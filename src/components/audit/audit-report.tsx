import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { AuditSnapshot } from "@/server/audit/access";
import { primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { runVisibilityAuditAction } from "@/server/audit/actions";

const SEVERITY_STYLES: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800",
  HIGH: "bg-orange-100 text-orange-800",
  MEDIUM: "bg-amber-100 text-amber-900",
  LOW: "bg-paper-deep text-brand-muted",
  INFO: "bg-paper-deep text-brand-muted",
};

const EVIDENCE_LABEL: Record<string, string> = {
  CANONICAL: "Your FoundNearBy profile",
  PUBLIC: "Public web check",
  CONNECTED: "Connected Google",
  UNAVAILABLE: "Not measured yet",
};

type AuditReportProps = {
  audit: AuditSnapshot;
  businessName: string;
};

/** Mobile-first report body for one completed (or failed) audit. */
export function AuditReport({ audit, businessName }: AuditReportProps) {
  const actionable = audit.findings.filter(
    (item) =>
      item.evidenceLevel !== "UNAVAILABLE" &&
      item.severity !== "INFO" &&
      item.actionHref
  );
  const unavailable = audit.findings.filter(
    (item) => item.evidenceLevel === "UNAVAILABLE"
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <section className="rounded-3xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-white/60 uppercase">
          Visibility score · {businessName}
        </p>
        <div className="mt-3 flex items-end justify-between gap-4">
          <div>
            <p className="font-display text-5xl font-semibold leading-none">
              {audit.status === "COMPLETE" && audit.overallScore !== null
                ? audit.overallScore
                : "—"}
            </p>
            <p className="mt-2 text-sm text-white/70">out of 100</p>
          </div>
          <p className="max-w-[11rem] text-right text-xs text-white/70">
            Based on {audit.measuredCount} of {audit.totalDimensions} areas we
            can measure today
          </p>
        </div>
        {audit.summary ? (
          <p className="mt-4 text-sm text-white/85">{audit.summary}</p>
        ) : null}
        <p className="mt-3 text-[11px] text-white/45">
          Methodology {audit.methodologyVersion} · review-only (no Google edits)
        </p>
      </section>

      <section>
        <h2 className="font-display text-lg font-semibold text-ink">
          Score breakdown
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          {audit.dimensions.map((dim) => (
            <li
              key={dim.key}
              className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3"
            >
              <span className="text-sm font-semibold text-ink">{dim.label}</span>
              {dim.status === "unavailable" || dim.score === null ? (
                <span className="text-xs font-medium text-brand-muted">
                  Not enough data
                </span>
              ) : (
                <span className="font-display text-base font-semibold text-ink">
                  {dim.score}
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {actionable.length > 0 ? (
        <section>
          <h2 className="font-display text-lg font-semibold text-ink">
            Make this stronger
          </h2>
          <p className="mt-1 text-sm text-brand-muted">
            Complete these on your profile. Connecting Google for live edits
            comes later.
          </p>
          <ul className="mt-3 flex flex-col gap-2.5">
            {actionable.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.actionHref ?? "/business"}
                  className="flex min-h-16 items-start gap-3 rounded-2xl border border-line bg-card px-4 py-3 transition active:bg-lime/30"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${SEVERITY_STYLES[item.severity] ?? SEVERITY_STYLES.INFO}`}
                      >
                        {item.severity.toLowerCase()}
                      </span>
                      <span className="text-[10px] font-medium text-brand-muted">
                        {EVIDENCE_LABEL[item.evidenceLevel]}
                      </span>
                    </span>
                    <span className="mt-1.5 block text-sm font-semibold text-ink">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-xs text-brand-muted">
                      {item.detail}
                    </span>
                    {item.actionLabel ? (
                      <span className="mt-2 inline-flex text-xs font-semibold text-ink">
                        {item.actionLabel}
                      </span>
                    ) : null}
                  </span>
                  <ChevronRightIcon className="mt-1 size-5 shrink-0 text-brand-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {unavailable.length > 0 ? (
        <section>
          <h2 className="font-display text-lg font-semibold text-ink">
            Coming in later audits
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {unavailable.map((item) => (
              <li
                key={item.id}
                className="rounded-2xl border border-dashed border-line bg-card/60 px-4 py-3"
              >
                <p className="text-sm font-semibold text-ink">{item.title}</p>
                <p className="mt-0.5 text-xs text-brand-muted">{item.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form action={runVisibilityAuditAction} className="pt-1">
        <SubmitButton pendingLabel="Running audit…" className={primaryButtonClass}>
          Run audit again
        </SubmitButton>
      </form>
    </div>
  );
}
