/**
 * @jest-environment jsdom
 */
import { render, screen, within } from "@testing-library/react";
import { ReportDayCard } from "@/components/local-intel/report-day-card";

jest.mock("@/server/local-intel-app/actions", () => ({ saveReportDayAction: jest.fn() }));

const NEXT = new Date(Date.UTC(2026, 11, 12));

describe("ReportDayCard", () => {
  it("offers every day from the 1st to the 28th and shows the day in use as chosen", () => {
    render(<ReportDayCard scanDay={12} effectiveDay={12} nextScan={NEXT} />);
    const select = screen.getByLabelText("Day of the month") as HTMLSelectElement;
    const options = within(select).getAllByRole("option");
    expect(options).toHaveLength(28);
    expect(options[0].textContent).toBe("The 1st");
    expect(options[1].textContent).toBe("The 2nd");
    expect(options[10].textContent).toBe("The 11th");
    expect(options[27].textContent).toBe("The 28th");
    expect(select.value).toBe("12");
    expect(select.name).toBe("day");
  });

  it("says when the next check is, in plain words", () => {
    render(<ReportDayCard scanDay={12} effectiveDay={12} nextScan={NEXT} />);
    expect(screen.getByText(/The next check is on 12 December 2026/)).toBeTruthy();
    expect(screen.getByText(/Once a month, while your business is open/)).toBeTruthy();
  });

  it("explains that a day was chosen for them when they have not chosen, and shows that day selected", () => {
    render(<ReportDayCard scanDay={null} effectiveDay={22} nextScan={NEXT} />);
    expect(screen.getByText(/We chose the 22nd for you/)).toBeTruthy();
    expect((screen.getByLabelText("Day of the month") as HTMLSelectElement).value).toBe("22");
  });

  it("does not say a day was chosen for them once they have chosen their own", () => {
    render(<ReportDayCard scanDay={5} effectiveDay={5} nextScan={NEXT} />);
    expect(screen.queryByText(/We chose/)).toBeNull();
  });

  it("leaves the next-check sentence out when there is no date, instead of showing a blank one", () => {
    render(<ReportDayCard scanDay={5} effectiveDay={5} nextScan={null} />);
    expect(screen.queryByText(/The next check is on/)).toBeNull();
  });

  it("has a save button and tells them a check already made this month is not repeated", () => {
    render(<ReportDayCard scanDay={5} effectiveDay={5} nextScan={NEXT} />);
    expect(screen.getByRole("button", { name: "Save day" })).toBeTruthy();
    expect(screen.getByText(/not repeated/)).toBeTruthy();
  });

  it("names its region for assistive technology", () => {
    render(<ReportDayCard scanDay={5} effectiveDay={5} nextScan={NEXT} />);
    expect(screen.getByRole("region", { name: "When your Maps ranking is checked" })).toBeTruthy();
  });
});
