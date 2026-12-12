/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import {
  NextStepsInsightCard,
  type NextStepRow,
} from "@/components/dashboard/insight-cards";

describe("NextStepsInsightCard", () => {
  const rows: NextStepRow[] = [
    { id: "a", title: "Add photos", detail: "d", href: null },
    { id: "b", title: "Add hours", detail: "d", href: "/tools/business" },
    { id: "c", title: "Add website", detail: "d", href: "/tools/business" },
    { id: "d", title: "Add services", detail: "d", href: "/tools/business" },
  ];

  it("shows two rows, counts the rest and opens the first actionable step", () => {
    render(<NextStepsInsightCard rows={rows} />);

    expect(screen.getByText("Add photos")).toBeTruthy();
    expect(screen.getByText("Add hours")).toBeTruthy();
    expect(screen.queryByText("Add website")).toBeNull();
    expect(screen.getByText("+2 more")).toBeTruthy();
    // "Soon" row is planned, not a link; the card links to the first real step.
    expect(screen.getByText("Soon")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "/tools/business"
    );
  });

  it("shows an all-good line with no link when nothing is left", () => {
    render(<NextStepsInsightCard rows={[]} />);

    expect(screen.getByText(/looks solid/i)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
