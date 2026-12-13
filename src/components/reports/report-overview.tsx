import { ArrowUpRightIcon, BadgeCheckIcon, Clock3Icon, InboxIcon, StarIcon } from "lucide-react";
import Link from "next/link";
import type { ActivityReport, ReportRange } from "@/server/reports/model";
import { REPORT_RANGE_LABEL } from "@/server/reports/model";
import type { ReviewAnalytics } from "@/server/reports/review-analytics-model";

/** Report overview uses existing report counts; pending sends never become confirmed work. */
export function ReportOverview({
  businessName,
  report,
  reviews,
  range,
}: {
  businessName: string;
  report: ActivityReport;
  reviews: ReviewAnalytics;
  range: ReportRange;
}) {
  const confirmed = report.lines.reduce((sum, line) => sum + line.confirmed, 0);
  const sent = report.lines.reduce((sum, line) => sum + line.sent, 0);
  const waiting = report.lines.reduce((sum, line) => sum + line.waiting, 0);
  const metrics = [
    { label: "Confirmed on Google", value: confirmed, note: "Sent and checked on your profile", icon: BadgeCheckIcon, tone: "confirmed" },
    { label: "Awaiting confirmation", value: sent, note: "Sent; waiting for a read-back", icon: Clock3Icon, tone: "sent" },
    { label: "Needs your approval", value: waiting, note: "Prepared and waiting for your OK", icon: InboxIcon, tone: "waiting" },
    { label: "New reviews", value: reviews.total, note: reviews.includesTestData ? "Synced review history · Test data" : "From your synced review history", icon: StarIcon, tone: "reviews" },
  ];

  return (
    <section className="fnb-report-overview" aria-label="Report overview">
      <div className="fnb-report-banner">
        <div>
          <p className="fnb-report-kicker">Your business, at a glance</p>
          <h2>{businessName}</h2>
          <p className="fnb-report-banner-note">The work behind your local presence. Every action, accounted for.</p>
        </div>
        <Link href="/tools/actions" className="fnb-report-banner-link">
          View workboard <ArrowUpRightIcon aria-hidden className="size-4" />
        </Link>
        <span className="fnb-report-period-label">{REPORT_RANGE_LABEL[range]}</span>
      </div>
      <dl className="fnb-report-metrics">
        {metrics.map(({ label, value, note, icon: Icon, tone }) => (
          <div key={label} className="fnb-report-metric" data-tone={tone}>
            <dt className="fnb-report-metric-top">
              <span>{label}</span>
              <span className="fnb-report-metric-icon"><Icon aria-hidden className="size-5" /></span>
            </dt>
            <dd className="fnb-report-metric-value">{value.toLocaleString()}</dd>
            <dd className="fnb-report-metric-note">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
