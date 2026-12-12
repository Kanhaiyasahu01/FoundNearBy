/**
 * @jest-environment jsdom
 */
import { render, screen, within } from "@testing-library/react";
import { MonthlyReport } from "@/components/reports/monthly-report";
import type { PointRecord, RunRecord } from "@/server/local-intel";
import type { MapsReportData, ReportKeyword } from "@/server/local-intel-app/report";
import type { UpdateInput } from "@/server/updates/model";
import { monthlyWindow } from "@/server/updates/windows";

const window = monthlyWindow(new Date("2026-11-30T12:00:00Z"), "Asia/Kolkata");

const urls = { open: "https://app.example.com/actions", reports: "https://app.example.com/tools/reports", verify: "https://business.google.com/locations" };

function input(over: Partial<UpdateInput> = {}): UpdateInput {
  return {
    kind: "monthly",
    businessName: "Sunrise Medical Store",
    periodLabel: "October 2026",
    listingVerified: true,
    done: { replies: 18, posts: 12, photos: 6, profile: 2 },
    waitingForOwner: 0,
    performance: { calls: { value: 42, previous: 31 }, directions: { value: 28, previous: 19 }, websiteClicks: { value: 96, previous: null } },
    reviews: null,
    score: null,
    phrases: null,
    urls,
    ...over,
  };
}

const point = (row: number, col: number, rank: number | null): PointRecord => ({
  id: `p${row}${col}`,
  row,
  col,
  lat: 22.285 + (row - 1) * 0.01,
  lng: 82.079 + (col - 1) * 0.01,
  correlationKey: "k",
  taskRef: "t",
  submission: "submitted",
  state: "ok",
  rank,
  sightings: [],
  note: null,
});
const grid = (rank: number | null) => Array.from({ length: 9 }, (_, i) => point(Math.floor(i / 3), i % 3, rank));

const run = (over: Partial<RunRecord> = {}): RunRecord => ({
  id: "r1",
  appRef: "a",
  subjectRef: "s",
  keyword: "pharmacy near me",
  languageCode: "en",
  subjectPlaceId: "p",
  gridSize: 3,
  radiusM: 2000,
  centerLat: 22.285,
  centerLng: 82.079,
  dataSource: "live",
  status: "SUCCEEDED",
  estimateMicroUsd: 5_400,
  chargedMicroUsd: 5_400,
  settledAt: null,
  methodologyVersion: 1,
  pollRound: 1,
  error: null,
  createdAt: new Date("2026-10-30T09:00:00Z"),
  startedAt: null,
  finishedAt: new Date("2026-10-30T10:00:00Z"),
  ...over,
});

const keyword = (over: Partial<ReportKeyword> = {}): ReportKeyword => ({
  keyword: "pharmacy near me",
  latest: run(),
  latestPoints: grid(4),
  latestMap: { kind: "plain" },
  baselineMap: { kind: "plain" },
  baseline: run({ id: "r0", createdAt: new Date("2026-09-30T09:00:00Z"), finishedAt: new Date("2026-09-30T10:00:00Z") }),
  baselinePoints: grid(12),
  comparison: { comparable: true, averageRankChange: -8, topShareChange: 0, foundShareChange: 0 },
  ...over,
});

const ready = (keywords: ReportKeyword[], over: Partial<Extract<MapsReportData, { state: "ready" }>> = {}): MapsReportData => ({
  state: "ready",
  dataSource: "live",
  distanceUnit: "km",
  areaName: "Jogipur",
  keywords,
  moreKeywords: 0,
  ...over,
});

describe("MonthlyReport header and numbers", () => {
  it("names the business and the month, and shows calls, directions and clicks with the change against last month", () => {
    render(<MonthlyReport input={input()} window={window} maps={{ state: "off" }} />);
    expect(screen.getByText("Sunrise Medical Store")).toBeTruthy();
    expect(screen.getByText("Monthly report · October 2026")).toBeTruthy();
    const calls = screen.getByText("Calls").closest("div") as HTMLElement;
    expect(within(calls).getByText("42")).toBeTruthy();
    expect(within(calls).getByText(/\+35% vs\. September/)).toBeTruthy();
    expect(within(screen.getByText("Direction requests").closest("div") as HTMLElement).getByText(/\+47% vs\. September/)).toBeTruthy();
  });

  it("shows a number with no comparison when there is no earlier month, and never invents one", () => {
    render(<MonthlyReport input={input()} window={window} maps={{ state: "off" }} />);
    const clicks = screen.getByText("Website clicks").closest("div") as HTMLElement;
    expect(within(clicks).getByText("96")).toBeTruthy();
    expect(within(clicks).queryByText(/vs\./)).toBeNull();
  });

  it("pairs every change with an arrow, so colour is not the only signal", () => {
    render(<MonthlyReport input={input({ performance: { calls: { value: 8, previous: 10 }, directions: { value: 5, previous: 5 }, websiteClicks: { value: 9, previous: 3 } } })} window={window} maps={{ state: "off" }} />);
    expect(screen.getByText(/-20% vs\. September/).textContent).toContain("↓");
    expect(screen.getByText(/same as September/).textContent).toContain("→");
    expect(screen.getByText(/\+200% vs\. September/).textContent).toContain("↑");
  });

  it("says Google has not shared the numbers, instead of showing zeros", () => {
    render(<MonthlyReport input={input({ performance: null })} window={window} maps={{ state: "off" }} />);
    expect(screen.getByText(/has not shared last month's calls/)).toBeTruthy();
    expect(screen.queryByText("Calls")).toBeNull();
  });

  it("tells an unverified business to verify, instead of showing zeros", () => {
    render(<MonthlyReport input={input({ performance: null, listingVerified: false })} window={window} maps={{ state: "off" }} />);
    expect(screen.getByText(/only for a verified profile/)).toBeTruthy();
  });
});

describe("MonthlyReport maps", () => {
  it("shows the first scan ever and the latest side by side for each keyword, with the change since you started", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} />);
    expect(screen.getByText("pharmacy near me", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("Your average position improved by 8 places since your first scan.")).toBeTruthy();
    expect(screen.getByText(/First scan, 30 Sep\w* 2026/)).toBeTruthy();
    expect(screen.getByText(/Latest scan, 30 Oct 2026/)).toBeTruthy();
    expect(screen.getAllByRole("group", { name: "Map ranking for pharmacy near me" })).toHaveLength(2);
  });

  it("draws printed ranks on the pins and one colour key for the whole section", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} />);
    expect(screen.getAllByLabelText("Colour key")).toHaveLength(1);
    expect(screen.getAllByRole("img", { name: /ranked in the top 3|ranked 4 to 10|ranked below 10/ }).length).toBeGreaterThan(0);
  });

  it("shows only the latest map on a first scan, and says when the change will appear", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ baseline: null, baselinePoints: [], comparison: null })])} />);
    expect(screen.getAllByRole("group", { name: "Map ranking for pharmacy near me" })).toHaveLength(1);
    expect(screen.getByText(/This is your first scan/)).toBeTruthy();
    expect(screen.queryByText(/First scan,/)).toBeNull();
    expect(screen.getByText(/since you started/)).toBeTruthy();
  });

  it("explains why two scans cannot be compared, instead of inventing a difference", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ comparison: { comparable: false, reason: "different_settings" } })])} />);
    expect(screen.getByText(/since the first scan, so the two maps cannot be compared fairly/)).toBeTruthy();
    expect(screen.queryByText(/improved by/)).toBeNull();
  });

  it("shows the headline numbers of the latest scan", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ latestPoints: grid(2) })])} />);
    const average = screen.getAllByText("Average position")[0].closest("div") as HTMLElement;
    expect(within(average).getByText("2")).toBeTruthy();
    expect(within(screen.getByText("Top 3 placements").closest("div") as HTMLElement).getByText("100%")).toBeTruthy();
    expect(within(screen.getByText("Share of local voice").closest("div") as HTMLElement).getByText("66.7%")).toBeTruthy(); // rank 2 everywhere: 20 of 30
  });

  it("colours the average position by its band and shows how far it moved since your first scan", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ latestPoints: grid(2), comparison: { comparable: true, averageRankChange: -8, topShareChange: 0, foundShareChange: 0 } })])} />);
    const tile = screen.getAllByText("Average position")[0].closest("div") as HTMLElement;
    expect(tile.className).toContain("bg-emerald-600");
    expect(within(tile).getByText("↑ 8 places better than your first scan")).toBeTruthy();
  });

  it("shows a red average with a downward arrow when the ranking got worse, and no note when the scans cannot be compared", () => {
    const worse = render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ latestPoints: grid(14), comparison: { comparable: true, averageRankChange: 3, topShareChange: 0, foundShareChange: 0 } })])} />);
    const tile = screen.getAllByText("Average position")[0].closest("div") as HTMLElement;
    expect(tile.className).toContain("bg-red-600");
    expect(within(tile).getByText("↓ 3 places worse than your first scan")).toBeTruthy();
    worse.unmount();
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ latestPoints: grid(14), comparison: { comparable: false, reason: "different_settings" } })])} />);
    expect(screen.queryByText(/places (better|worse) than/)).toBeNull();
  });

  it("draws each scan on its own background, so a changed area never shows under the wrong picture", () => {
    const own = { kind: "image", src: "/api/local-intel/basemap/v1-z13-s512-x1.00-y2.00", attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" } as const;
    const { container } = render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ latestMap: own, baselineMap: { kind: "plain" } })])} />);
    expect([...container.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual([own.src]);
    expect(screen.getAllByText("Schematic view")).toHaveLength(1);
  });

  it("says how big an area the map covers, in kilometres or in miles by the business's country", () => {
    const km = render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} />);
    expect(screen.getByText("Area: about 2 km around your business, 3 × 3 points")).toBeTruthy();
    km.unmount();
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword()], { distanceUnit: "mi" })} />);
    expect(screen.getByText(/Area: about 1\.2 mi around your business, 3 × 3 points/)).toBeTruthy();
  });

  it("gives the first and the latest scan their own numbers under their maps, to read side by side", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} />);
    const first = screen.getByText(/First scan, 30 Sep\w* 2026/).closest("figcaption") as HTMLElement;
    expect(first.textContent).toContain("Average position 12");
    expect(first.textContent).toContain("Top 3: 0%");
    const latest = screen.getByText(/Latest scan, 30 Oct 2026/).closest("figcaption") as HTMLElement;
    expect(latest.textContent).toContain("Average position 4");
  });

  it("shows a leading competitor's improvement percentage from the click-share points, since the first scan", () => {
    // Every point moved from rank 12 (0.9 points) to rank 4 (10 points): (10 - 0.9) / 0.9 = +1,011.1%.
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} />);
    const tile = screen.getByText("Improvement").closest("div") as HTMLElement;
    expect(within(tile).getByText("+1,011.1%")).toBeTruthy();
    expect(within(tile).getByText(/↑ click share since your first scan/)).toBeTruthy();
  });

  it("shows a falling improvement as a negative percentage with a downward arrow", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ latestPoints: grid(12), baselinePoints: grid(4), comparison: { comparable: true, averageRankChange: 8, topShareChange: 0, foundShareChange: 0 } })])} />);
    const tile = screen.getByText("Improvement").closest("div") as HTMLElement;
    expect(within(tile).getByText("-91.0%")).toBeTruthy();
    expect(within(tile).getByText(/↓ click share since your first scan/)).toBeTruthy();
  });

  it("shows the share of local voice and the top 3 placements, and no improvement tile when there is nothing to compare", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ baseline: null, baselinePoints: [], baselineMap: null, comparison: null, latestPoints: grid(3) })])} />);
    expect(within(screen.getByText("Share of local voice").closest("div") as HTMLElement).getByText("50%")).toBeTruthy();
    expect(within(screen.getByText("Top 3 placements").closest("div") as HTMLElement).getByText("100%")).toBeTruthy();
    expect(screen.queryByText("Improvement")).toBeNull();
  });

  it("shows no improvement percentage when the scans cannot be compared fairly, or when the business started with no click share", () => {
    const { unmount } = render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ comparison: { comparable: false, reason: "different_settings" } })])} />);
    expect(screen.queryByText("Improvement")).toBeNull();
    unmount();
    const nothingBefore = grid(null);
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword({ baselinePoints: nothingBefore })])} />);
    expect(screen.queryByText("Improvement")).toBeNull();
  });

  it("says which scans the maps show: the latest, or those as they stood at the end of a past month", () => {
    const { rerender } = render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} mapsNote="Showing your latest scans." />);
    expect(screen.getByText("Showing your latest scans.")).toBeTruthy();
    rerender(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} mapsNote="Showing your scans as they were at the end of September 2026." />);
    expect(screen.getByText(/as they were at the end of September 2026/)).toBeTruthy();
    expect(screen.queryByText("Showing your latest scans.")).toBeNull();
  });

  it("shows no note when none is given, and none when there are no maps to describe", () => {
    const { rerender } = render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} />);
    expect(screen.queryByText(/Showing your/)).toBeNull();
    rerender(<MonthlyReport input={input()} window={window} maps={{ state: "no_scans" }} mapsNote="Showing your latest scans." />);
    expect(screen.queryByText("Showing your latest scans.")).toBeNull();
  });

  it("marks sample data, and says how many more keywords are on the Maps ranking screen", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword()], { dataSource: "sandbox", moreKeywords: 2 })} />);
    expect(screen.getByRole("note").textContent).toContain("Sample data");
    expect(screen.getByText(/2 more keywords are on the/)).toBeTruthy();
  });

  it.each([
    ["not set up", { state: "not_set_up" } as MapsReportData, /not set up yet/],
    ["no finished scan", { state: "no_scans" } as MapsReportData, /No scan had finished by then/],
  ])("says what is missing when %s, and leaves no blank", (_name, maps, text) => {
    render(<MonthlyReport input={input()} window={window} maps={maps} />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("leaves the maps section out when the feature is off", () => {
    render(<MonthlyReport input={input()} window={window} maps={{ state: "off" }} />);
    expect(screen.queryByText("Where you show up on Google Maps")).toBeNull();
  });

  it("links to the full Maps ranking screen", () => {
    render(<MonthlyReport input={input()} window={window} maps={ready([keyword()])} />);
    expect(screen.getByRole("link", { name: "See every point and who beats you" }).getAttribute("href")).toBe("/tools/maps");
  });
});

describe("MonthlyReport work completed", () => {
  it("shows the four kinds of work with their real counts", () => {
    render(<MonthlyReport input={input()} window={window} maps={{ state: "off" }} />);
    const work = screen.getByRole("heading", { name: "Work completed this month" }).closest("section") as HTMLElement;
    expect(within(work).getByText("Google posts published").previousElementSibling?.textContent).toBe("12");
    expect(within(work).getByText("Review replies").previousElementSibling?.textContent).toBe("18");
    expect(within(work).getByText("Photos added").previousElementSibling?.textContent).toBe("6");
    expect(within(work).getByText("Profile updates").previousElementSibling?.textContent).toBe("2");
  });

  it("says so in a sentence when nothing was sent, and explains an unverified profile", () => {
    const none = { replies: 0, posts: 0, photos: 0, profile: 0 };
    const { rerender } = render(<MonthlyReport input={input({ done: none })} window={window} maps={{ state: "off" }} />);
    expect(screen.getByText(/Nothing was sent to Google this month/)).toBeTruthy();
    rerender(<MonthlyReport input={input({ done: none, listingVerified: false })} window={window} maps={{ state: "off" }} />);
    expect(screen.getByText(/because your profile is not verified yet/)).toBeTruthy();
  });
});
