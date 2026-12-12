/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { MapsRankingCard } from "@/components/dashboard/maps-ranking-card";
import type { MapsSummary } from "@/server/local-intel-app/summary";
import { loadMapsSummary } from "@/server/local-intel-app/summary";
import type { GridCell } from "@/server/local-intel-app/view-model";

jest.mock("@/server/local-intel-app/summary", () => ({ loadMapsSummary: jest.fn() }));
const load = loadMapsSummary as jest.MockedFunction<typeof loadMapsSummary>;

const cell = (row: number, col: number, band: GridCell["band"]): GridCell => ({ row, col, lat: 0, lng: 0, band, label: "1", description: "" });
const cells = [[cell(0, 0, "top"), cell(0, 1, "good")], [cell(1, 0, "deep"), cell(1, 1, "not_found")]];

async function show(summary: MapsSummary) {
  load.mockResolvedValue(summary);
  render(await MapsRankingCard({ businessId: "b1" }));
}

describe("the Home Maps ranking card", () => {
  it("is absent when the feature is not set up on the server", async () => {
    load.mockResolvedValue({ state: "off" });
    expect(await MapsRankingCard({ businessId: "b1" })).toBeNull();
  });

  it.each<[string, MapsSummary, RegExp]>([
    ["no setup yet, testing", { state: "not_set_up", sample: false, mode: "manual" }, /Set up from your Google profile in one tap/],
    ["no setup yet, the agent will do it", { state: "not_set_up", sample: false, mode: "agent" }, /AI agent is setting up/],
    ["no setup yet, not switched on", { state: "not_set_up", sample: false, mode: "off" }, /not switched on for your account yet/],
    ["setup but no scan, testing", { state: "no_scan", sample: false, mode: "manual", keyword: "pharmacy" }, /run your first scan/],
    ["setup but no scan, the agent will do it", { state: "no_scan", sample: false, mode: "agent", keyword: "pharmacy" }, /AI agent will run your first map scan/],
    ["a scan in progress", { state: "running", sample: false, keyword: "pharmacy", scored: 3, total: 9 }, /3 of 9 points done/],
  ])("shows one clear next step for %s, and links to the full screen", async (_name, summary, text) => {
    await show(summary);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/tools/maps");
    expect(screen.getByText("Premium")).toBeTruthy();
  });

  it("shows the latest map with the headline numbers", async () => {
    await show({
      state: "ready",
      sample: false,
      keyword: "pharmacy near me",
      cells,
      averageRank: 4.2,
      topShare: 0.56,
      foundShare: 0.9,
      scored: 4,
      total: 4,
      finishedAt: new Date("2026-12-01T10:00:00Z"),
      failed: false,
    });
    expect(screen.getByText("4.2")).toBeTruthy();
    expect(screen.getByText("56%")).toBeTruthy();
    expect(screen.getByText(/pharmacy near me/)).toBeTruthy();
    expect(screen.queryByText(/of 4 points/)).toBeNull();
  });

  it("says when only part of the scan came back", async () => {
    await show({ state: "ready", sample: false, keyword: "k", cells, averageRank: 2, topShare: 0.5, foundShare: 1, scored: 3, total: 4, finishedAt: null, failed: false });
    expect(screen.getByText(/3 of 4 points/)).toBeTruthy();
  });

  it("says a scan failed instead of showing empty numbers", async () => {
    await show({ state: "ready", sample: false, keyword: "k", cells, averageRank: null, topShare: null, foundShare: null, scored: 0, total: 4, finishedAt: null, failed: true });
    expect(screen.getByText(/did not finish/)).toBeTruthy();
  });

  it("always labels sample data so it is never mistaken for a real ranking", async () => {
    await show({ state: "not_set_up", sample: true, mode: "manual" });
    expect(screen.getByText("Sample data")).toBeTruthy();
  });
});
