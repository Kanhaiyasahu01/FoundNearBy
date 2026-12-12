/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { WeekCard } from "@/components/dashboard/week-card";
import type { HomeScoreModel, HomeTask } from "@/server/optimization/home-model";
import { buildWeeklyPlan, type WeeklyPlanInput } from "@/server/optimization/weekly-plan";

// The "I've done this" button posts to a server action; keep server code out of this component test.
jest.mock("@/server/optimization/fix-check-actions", () => ({ markFixDoneAction: jest.fn() }));

const planInput: WeeklyPlanInput = {
  locked: false,
  unansweredOverTwoDays: 0,
  repliesWaitingForOwner: 0,
  reviewLinkOpenedThisWeek: false,
  newReviewsThisWeek: 0,
  photoThisWeek: false,
  postThisWeek: false,
  gains: { post_fresh: 4, photo_fresh: 4 },
};

const task = (n: number): HomeTask => ({
  id: `t${n}`,
  title: `Fix number ${n} has a rather long title that must wrap, not be cut`,
  detail: "What we saw.",
  fix: "What to do.",
  fixKind: "add_services",
  severity: "medium",
  gain: 2,
  label: "Do it",
  href: "/tools/business",
  external: false,
  overdue: false,
});

const model = (count: number): HomeScoreModel => ({
  state: "scored",
  score: 82,
  change: null,
  tasks: Array.from({ length: count }, (_, i) => task(i + 1)),
  potentialGain: 18,
});

describe("WeekCard", () => {
  it("shows the four habits with progress and what is done", () => {
    render(<WeekCard plan={buildWeeklyPlan({ ...planInput, postThisWeek: true })} weeksInARow={0} model={model(0)} otherFixes={[]} />);
    expect(screen.getByText("2 of 4 done · resets every Monday")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Weekly plan" }).getAttribute("aria-valuenow")).toBe("2");
    expect(screen.getByText(/Post an update/)).toBeTruthy();
    expect(screen.getByText(/Post an update/).textContent).toContain("done this week");
    expect(screen.getByText(/Add a photo/).textContent).toContain("not done yet");
    // A habit that is not done links to where it is done; points show only where they apply.
    // The post habit is done, so it has no button; the habits still to do link to where they are done.
    expect(screen.queryByRole("link", { name: /Write a post/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Upload photo/ }).getAttribute("href")).toBe("/tools/photos");
    expect(screen.getByRole("link", { name: /Get a review/ }).getAttribute("href")).toBe("/tools/reviews");
    expect(screen.getAllByText("+4 points")).toHaveLength(1);
  });

  it("says so when the week is complete", () => {
    render(
      <WeekCard
        plan={buildWeeklyPlan({ ...planInput, photoThisWeek: true, postThisWeek: true, newReviewsThisWeek: 1 })}
        weeksInARow={0}
        model={model(0)}
        otherFixes={[]}
      />
    );
    expect(screen.getByText(/You are done for this week/)).toBeTruthy();
  });

  it("shows weeks in a row only from two", () => {
    const plan = buildWeeklyPlan(planInput);
    const { rerender } = render(<WeekCard plan={plan} weeksInARow={1} model={model(0)} otherFixes={[]} />);
    expect(screen.queryByText(/weeks in a row/)).toBeNull();
    rerender(<WeekCard plan={plan} weeksInARow={3} model={model(0)} otherFixes={[]} />);
    expect(screen.getByText("3 weeks in a row")).toBeTruthy();
  });

  it("shows a locked plan, not a failing one, before the listing is verified", () => {
    render(<WeekCard plan={buildWeeklyPlan({ ...planInput, locked: true })} weeksInARow={0} model={model(0)} otherFixes={[]} />);
    expect(screen.getByText(/starts once Google shows your profile as verified/)).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText(/0 of 4/)).toBeNull();
  });

  it("shows up to three other fixes with wrapping titles, and a link to ALL of them with the hero's numbers", () => {
    const fixes = [1, 2, 3, 4, 5].map(task);
    render(<WeekCard plan={buildWeeklyPlan(planInput)} weeksInARow={0} model={model(8)} otherFixes={fixes} />);
    expect(screen.getByText(/Fix number 3 /)).toBeTruthy();
    expect(screen.queryByText(/Fix number 4 /)).toBeNull();
    expect(screen.getByText(/Fix number 1 /).className).toContain("line-clamp-2");
    const all = screen.getByRole("link", { name: /See all 8 fixes · 18 points to reach 100/ });
    expect(all.getAttribute("href")).toBe("/tools/score");
  });
});
