/**
 * @jest-environment jsdom
 */
import { render } from "@testing-library/react";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { INSIGHT_CARD_SIZE } from "@/components/dashboard/insight-card";

describe("DashboardSkeleton", () => {
  it("reserves hero, launcher, and insight footprints for CLS-safe loading", () => {
    const { container } = render(<DashboardSkeleton />);
    const root = container.firstElementChild;
    expect(root?.className).toContain("min-w-0");

    // The Today and numbers stubs reserve the height of the real cards.
    expect(container.querySelector('[data-testid="week-stub"]')?.className).toContain("min-h-72");
    expect(container.querySelector('[data-testid="numbers-stub"]')?.className).toContain("min-h-48");

    // Insight stubs reuse the live card size token so Suspense cannot drift.
    const insightStubs = container.querySelectorAll(
      `[class*="${INSIGHT_CARD_SIZE.split(" ")[0]}"]`
    );
    expect(insightStubs.length).toBeGreaterThanOrEqual(3);
  });
});
