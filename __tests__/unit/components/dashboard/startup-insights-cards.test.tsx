/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { PerformanceStoryBlock } from "@/components/dashboard/performance-story";
import { ServicesGapCard } from "@/components/dashboard/services-gap-card";
import { buildPerformanceStory } from "@/server/optimization/startup-insights-model";

// "Prepare for my approval" posts to a server action; keep server code out of this component test.
jest.mock("@/server/actions/service-proposal-actions", () => ({ prepareServicesNowAction: jest.fn() }));

const story = (over: Parameters<typeof buildPerformanceStory>[0]) => buildPerformanceStory(over);

const base = {
  actions: { current: 30, previous: 20, hasTrend: true, calls: 10, directions: 10, websiteClicks: 10 },
  shown: { current: 600, previous: 500 },
  sentLast28Days: 2,
  openFixes: 3,
  potentialGain: 12,
  topFix: { label: "Add services", href: "/tools/business", external: false },
};

describe("PerformanceStoryBlock", () => {
  it("shows the headline, what changed, the keep-going line and an in-app button", () => {
    render(<PerformanceStoryBlock story={story(base)} />);
    expect(screen.getByRole("heading", { name: "Customer actions are up by 10" })).toBeInTheDocument();
    expect(screen.getByText(/FoundNearBy sent 2 updates to Google in the same 28 days/)).toBeInTheDocument();
    expect(screen.getByText(/3 fixes are still open, worth up to 12 points/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Add services/ })).toHaveAttribute("href", "/tools/business");
  });

  it("opens an external fix (Google) in a new tab with a safe rel", () => {
    render(
      <PerformanceStoryBlock
        story={story({ ...base, topFix: { label: "Fix on Google", href: "https://www.google.com/search?q=x", external: true } })}
      />
    );
    const link = screen.getByRole("link", { name: /Fix on Google/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("says the numbers are still building for a new listing, without a trend", () => {
    render(
      <PerformanceStoryBlock
        story={story({ ...base, actions: { current: 0, previous: 0, hasTrend: false, calls: 0, directions: 0, websiteClicks: 0 }, sentLast28Days: 0 })}
      />
    );
    expect(screen.getByRole("heading", { name: "Your numbers are still building" })).toBeInTheDocument();
    expect(screen.getByText(/too few to call a trend/)).toBeInTheDocument();
  });

  it("states a drop plainly and never gives a reason for it", () => {
    const { container } = render(
      <PerformanceStoryBlock
        story={story({ ...base, actions: { current: 10, previous: 30, hasTrend: true, calls: 4, directions: 3, websiteClicks: 3 } })}
      />
    );
    expect(screen.getByRole("heading", { name: "Customer actions are down by 20" })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/because|due to|caused/i);
  });
});

describe("ServicesGapCard", () => {
  const gap = { offered: 9, listed: 0, missing: ["Prescription filling", "Delivery", "Vaccinations"] };

  it("lists what Google offers that is not listed, and tells the owner to add only what the business really offers", () => {
    render(<ServicesGapCard gap={gap} />);
    expect(screen.getByRole("heading", { name: "Services Google lists for your category" })).toBeInTheDocument();
    expect(screen.getByText("Google lists 9 for your category. Your Google profile shows 0.")).toBeInTheDocument();
    expect(screen.getByText("Vaccinations")).toBeInTheDocument();
    expect(screen.getByText(/Add only the ones you really offer/)).toBeInTheDocument();
    expect(screen.getByText(/skip any you already list under another name/)).toBeInTheDocument();
    // The owner can have it prepared for approval, or choose by hand.
    expect(screen.getByRole("button", { name: "Prepare for my approval" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose them myself" })).toHaveAttribute("href", "/tools/business");
  });

  it("replaces the button with a note while the profile is not verified (Google features are paused)", () => {
    render(<ServicesGapCard gap={gap} locked />);
    expect(screen.queryByRole("button", { name: "Prepare for my approval" })).toBeNull();
    expect(screen.getByText(/unlocks once your Google profile is verified/)).toBeInTheDocument();
  });

  it("names a few and says how many more, never a wall of chips", () => {
    const many = Array.from({ length: 12 }, (_, i) => `Service ${i + 1}`);
    render(<ServicesGapCard gap={{ offered: 12, listed: 0, missing: many }} />);
    expect(screen.getByText("Service 8")).toBeInTheDocument();
    expect(screen.queryByText("Service 9")).toBeNull();
    expect(screen.getByText("and 4 more")).toBeInTheDocument();
  });

  it("renders nothing when there is no Google list or nothing is missing", () => {
    expect(render(<ServicesGapCard gap={null} />).container).toBeEmptyDOMElement();
    expect(render(<ServicesGapCard gap={{ offered: 3, listed: 3, missing: [] }} />).container).toBeEmptyDOMElement();
  });
});
