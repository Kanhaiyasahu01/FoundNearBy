/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { BeforeAfterCard } from "@/components/local-intel/before-after-card";
import { HistoryCard } from "@/components/local-intel/history-card";
import { TestGuardCard } from "@/components/local-intel/test-guard-card";
import type { PointRecord, RunRecord } from "@/server/local-intel";
import type { BeforeAfter, GuardStatus } from "@/server/local-intel-app/load";

const point = (row: number, col: number, rank: number | null): PointRecord => ({
  id: `p${row}${col}`,
  row,
  col,
  lat: 0,
  lng: 0,
  correlationKey: "k",
  taskRef: "t",
  submission: "submitted",
  state: "ok",
  rank,
  sightings: [],
  note: null,
});

const run = (over: Partial<RunRecord> = {}): RunRecord => ({
  id: "r1",
  appRef: "a",
  subjectRef: "s",
  keyword: "pharmacy",
  languageCode: "en",
  subjectPlaceId: "p",
  gridSize: 3,
  radiusM: 2000,
  centerLat: 1,
  centerLng: 1,
  dataSource: "live",
  status: "SUCCEEDED",
  estimateMicroUsd: 5_400,
  chargedMicroUsd: 5_400,
  settledAt: new Date("2026-12-01T10:00:00Z"),
  methodologyVersion: 1,
  pollRound: 1,
  error: null,
  createdAt: new Date("2026-12-01T09:00:00Z"),
  startedAt: new Date("2026-12-01T09:00:00Z"),
  finishedAt: new Date("2026-12-01T10:00:00Z"),
  ...over,
});

const grid = (rank: number | null) => Array.from({ length: 9 }, (_, i) => point(Math.floor(i / 3), i % 3, rank));

describe("BeforeAfterCard", () => {
  const base = (comparison: BeforeAfter["comparison"]): BeforeAfter => ({
    baseline: run({ id: "r0", finishedAt: new Date("2026-11-01T10:00:00Z") }),
    baselinePoints: grid(12),
    baselineMap: { kind: "plain" },
    comparison,
  });

  it("says in one sentence how far the business moved up", () => {
    render(<BeforeAfterCard data={base({ comparable: true, averageRankChange: -3.25, topShareChange: 0.2, foundShareChange: 0.1 })} latest={run()} latestPoints={grid(4)} base={{ kind: "plain" }} />);
    expect(screen.getByText("Your average position improved by 3.25 places since the first scan.")).toBeTruthy();
    expect(screen.getByText(/First scan, 1 Nov 2026/)).toBeTruthy();
    expect(screen.getByText(/Latest, 1 Dec 2026/)).toBeTruthy();
  });

  it("says plainly when the business moved down or did not move", () => {
    const { rerender } = render(<BeforeAfterCard data={base({ comparable: true, averageRankChange: 1, topShareChange: 0, foundShareChange: 0 })} latest={run()} latestPoints={grid(4)} base={{ kind: "plain" }} />);
    expect(screen.getByText("Your average position is 1 place lower than at the first scan.")).toBeTruthy();
    rerender(<BeforeAfterCard data={base({ comparable: true, averageRankChange: 0, topShareChange: 0, foundShareChange: 0 })} latest={run()} latestPoints={grid(4)} base={{ kind: "plain" }} />);
    expect(screen.getByText("Your average position has not changed since the first scan.")).toBeTruthy();
  });

  it("explains why two scans cannot be compared instead of inventing a difference", () => {
    render(<BeforeAfterCard data={base({ comparable: false, reason: "different_settings" })} latest={run()} latestPoints={grid(4)} base={{ kind: "plain" }} />);
    expect(screen.getByText(/cannot be compared fairly/)).toBeTruthy();
    expect(screen.queryByText(/improved by/)).toBeNull();
  });
});

describe("TestGuardCard", () => {
  const guard: GuardStatus = {
    allowed: true,
    paused: false,
    balanceMicroUsd: 1_000_000,
    testBudgetMicroUsd: 800_000,
    testSpentMicroUsd: 15_000,
    maxPointsPerScan: 25,
    minBalanceMicroUsd: 200_000,
  };

  it("puts every fence in view", () => {
    render(<TestGuardCard guard={guard} />);
    expect(screen.getByText("$1.00")).toBeTruthy();
    expect(screen.getByText("$0.015 of $0.80 ($0.785 left)")).toBeTruthy();
    expect(screen.getByText("25 points")).toBeTruthy();
    expect(screen.getByText("$0.20")).toBeTruthy();
    expect(screen.queryByText(/paused/i)).toBeNull();
  });

  it("says so when real scans are paused or the business is not allowed", () => {
    render(<TestGuardCard guard={{ ...guard, paused: true, allowed: false }} />);
    expect(screen.getByText(/Real scans are paused/)).toBeTruthy();
    expect(screen.getByText(/not on the list allowed/)).toBeTruthy();
  });

  it("says when the balance could not be read", () => {
    render(<TestGuardCard guard={{ ...guard, balanceMicroUsd: null }} />);
    expect(screen.getByText("could not be read")).toBeTruthy();
  });

  it("never shows a negative amount left when the budget is used up", () => {
    render(<TestGuardCard guard={{ ...guard, testSpentMicroUsd: 900_000 }} />);
    expect(screen.getByText("$0.90 of $0.80 ($0.00 left)")).toBeTruthy();
  });
});

describe("HistoryCard", () => {
  it("shows nothing when there are no scans", () => {
    const { container } = render(<HistoryCard runs={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows each scan's status and what it cost, and calls sample scans free", () => {
    render(
      <HistoryCard
        runs={[
          run({ id: "a", keyword: "pharmacy", chargedMicroUsd: 15_000 }),
          run({ id: "b", keyword: "chemist", status: "COLLECTING", settledAt: null, chargedMicroUsd: 0, estimateMicroUsd: 15_000 }),
          run({ id: "c", keyword: "sample", dataSource: "sandbox", chargedMicroUsd: 0, estimateMicroUsd: 0 }),
          run({ id: "d", keyword: "broken", status: "FAILED", chargedMicroUsd: 0 }),
        ]}
      />,
    );
    expect(screen.getByText("$0.015")).toBeTruthy();
    expect(screen.getByText("$0.015 reserved")).toBeTruthy();
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.getByText("Did not finish")).toBeTruthy();
    expect(screen.getByText("In progress")).toBeTruthy();
  });
});
