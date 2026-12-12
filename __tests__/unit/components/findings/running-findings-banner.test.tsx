/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { RunningFindingsBanner } from "@/components/findings/running-findings-banner";

const refresh = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

describe("RunningFindingsBanner", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    refresh.mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("says the findings are running and exposes it as a polite status for screen readers", () => {
    render(<RunningFindingsBanner />);
    const status = screen.getByRole("status", { name: "Running your findings" });
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText("Running your findings…")).toBeInTheDocument();
    expect(screen.getByText(/Nothing is changed on Google/)).toBeInTheDocument();
  });

  it("draws a moving bar (hidden from assistive tech, no fake percentage)", () => {
    const { container } = render(<RunningFindingsBanner />);
    expect(container.querySelector(".findings-bar")).not.toBeNull();
    expect(container.querySelector("[role='progressbar']")).toBeNull();
  });

  it("refreshes the page every few seconds so the score replaces it, and stops after about two minutes", () => {
    render(<RunningFindingsBanner />);
    jest.advanceTimersByTime(3000);
    expect(refresh).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(3000 * 100);
    expect(refresh).toHaveBeenCalledTimes(40);
  });
});
