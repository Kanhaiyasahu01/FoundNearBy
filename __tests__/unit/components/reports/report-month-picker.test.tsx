/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { ReportMonthPicker } from "@/components/reports/report-month-picker";
import type { ReportMonth } from "@/server/local-intel-app/report-months";

const months: ReportMonth[] = [
  { key: "2026-10", year: 2026, month: 10, label: "October 2026" },
  { key: "2026-09", year: 2026, month: 9, label: "September 2026" },
];

describe("ReportMonthPicker", () => {
  it("offers the latest report first, then each past month, as links", () => {
    render(<ReportMonthPicker months={months} selectedKey={null} />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Latest", "October 2026", "September 2026"]);
    expect(links[0].getAttribute("href")).toBe("/tools/updates?kind=monthly");
    expect(links[1].getAttribute("href")).toBe("/tools/updates?kind=monthly&month=2026-10");
    expect(links[2].getAttribute("href")).toBe("/tools/updates?kind=monthly&month=2026-09");
  });

  it("marks the latest as the current page when no month is chosen", () => {
    render(<ReportMonthPicker months={months} selectedKey={null} />);
    expect(screen.getByRole("link", { name: "Latest" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "October 2026" }).getAttribute("aria-current")).toBeNull();
  });

  it("marks the chosen past month as the current page, and not the latest", () => {
    render(<ReportMonthPicker months={months} selectedKey="2026-09" />);
    expect(screen.getByRole("link", { name: "September 2026" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Latest" }).getAttribute("aria-current")).toBeNull();
  });

  it("shows nothing at all when there is no past month to open, instead of a lone button", () => {
    const { container } = render(<ReportMonthPicker months={[]} selectedKey={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("is a labelled navigation for assistive technology", () => {
    render(<ReportMonthPicker months={months} selectedKey={null} />);
    expect(screen.getByRole("navigation", { name: "Past reports" })).toBeTruthy();
  });
});
