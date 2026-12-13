/** @jest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { ReportOverview } from "@/components/reports/report-overview";
import { buildActivityReport } from "@/server/reports/model";
import { buildReviewAnalytics } from "@/server/reports/review-analytics-model";

const reviews = buildReviewAnalytics({ byStar: [{ star: 5, count: 2, isTestData: true }], prior: { average: null, count: 0 }, repliedCount: 0, replyMinutes: [] });

function metricValue(label: string) {
  const term = screen.getByText(label);
  return term.closest(".fnb-report-metric")?.querySelector("dd")?.textContent;
}

test("keeps verified work separate from submitted, queued and waiting work", () => {
  const report = buildActivityReport([
    { type: "GBP_REVIEW_REPLY", status: "VERIFIED", autoApproved: true, count: 3 },
    { type: "GBP_LOCAL_POST", status: "VERIFIED", autoApproved: false, count: 1 },
    { type: "GBP_PROFILE_UPDATE", status: "SUBMITTED", autoApproved: false, count: 5 },
    { type: "GBP_LOCAL_POST", status: "APPROVED", autoApproved: false, count: 8 },
    { type: "GBP_MEDIA_CREATE", status: "AWAITING_APPROVAL", autoApproved: false, count: 6 },
  ]);
  render(<ReportOverview businessName="Sample business" report={report} reviews={reviews} range="28" />);
  expect(metricValue("Confirmed on Google")).toBe("4");
  expect(metricValue("Awaiting confirmation")).toBe("5");
  expect(metricValue("Needs your approval")).toBe("6");
  expect(metricValue("New reviews")).toBe("2");
  expect(screen.getByText(/Synced review history · Test data/)).toBeInTheDocument();
  expect(screen.getByText("Last 28 days")).toBeInTheDocument();
});

test("shows an empty period without inventing completed work or growth", () => {
  const emptyReviews = buildReviewAnalytics({ byStar: [], prior: { average: null, count: 0 }, repliedCount: 0, replyMinutes: [] });
  render(<ReportOverview businessName="New business" report={buildActivityReport([])} reviews={emptyReviews} range="today" />);
  expect(metricValue("Confirmed on Google")).toBe("0");
  expect(metricValue("New reviews")).toBe("0");
  expect(screen.getByText("Today")).toBeInTheDocument();
  expect(screen.queryByText(/%|increase|growth/i)).not.toBeInTheDocument();
});
