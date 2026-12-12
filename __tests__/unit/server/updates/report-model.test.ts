import { nothingDone, percentChange, previousMonthName, reportTiles, workRows } from "@/server/updates/report-model";
import { monthlyWindow } from "@/server/updates/windows";

describe("percentChange", () => {
  it("words a rise and a fall as a whole percentage against the month before", () => {
    expect(percentChange(42, 31, "March")).toEqual({ text: "+35% vs. March", tone: "up" });
    expect(percentChange(28, 19, "March")).toEqual({ text: "+47% vs. March", tone: "up" });
    expect(percentChange(8, 10, "March")).toEqual({ text: "-20% vs. March", tone: "down" });
  });

  it("says the same when nothing moved, and about the same when the change rounds to nothing", () => {
    expect(percentChange(5, 5, "March")).toEqual({ text: "same as March", tone: "flat" });
    expect(percentChange(0, 0, "March")).toEqual({ text: "same as March", tone: "flat" });
    expect(percentChange(1001, 1000, "March")).toEqual({ text: "about the same as March", tone: "flat" });
  });

  it("has no percentage when going up from zero, and says nothing when there is no earlier month", () => {
    expect(percentChange(7, 0, "March")).toEqual({ text: "up from 0 in March", tone: "up" });
    expect(percentChange(7, null, "March")).toBeNull();
    expect(percentChange(0, null, "March")).toBeNull();
  });

  it("shows a drop to zero as -100%", () => {
    expect(percentChange(0, 12, "March")).toEqual({ text: "-100% vs. March", tone: "down" });
  });
});

describe("reportTiles", () => {
  it("gives calls, directions and website clicks, each with its change", () => {
    const tiles = reportTiles(
      { calls: { value: 42, previous: 31 }, directions: { value: 28, previous: 19 }, websiteClicks: { value: 96, previous: null } },
      "March",
    );
    expect(tiles?.map((t) => [t.label, t.value, t.change?.text ?? null])).toEqual([
      ["Calls", 42, "+35% vs. March"],
      ["Direction requests", 28, "+47% vs. March"],
      ["Website clicks", 96, null],
    ]);
  });

  it("gives nothing, never three zeros, when Google has not shared the numbers", () => {
    expect(reportTiles(null, "March")).toBeNull();
  });
});

describe("workRows and nothingDone", () => {
  it("lists the four kinds of work with their real counts", () => {
    expect(workRows({ posts: 12, replies: 18, photos: 6, profile: 2 }).map((r) => [r.label, r.count])).toEqual([
      ["Google posts published", 12],
      ["Review replies", 18],
      ["Photos added", 6],
      ["Profile updates", 2],
    ]);
  });

  it("knows when nothing was sent, so the report can say so in words", () => {
    expect(nothingDone({ posts: 0, replies: 0, photos: 0, profile: 0 })).toBe(true);
    expect(nothingDone({ posts: 0, replies: 1, photos: 0, profile: 0 })).toBe(false);
  });
});

describe("previousMonthName", () => {
  it("names the month before the reported one, across a year change", () => {
    expect(previousMonthName(monthlyWindow(new Date("2026-11-30T12:00:00Z"), "Asia/Kolkata"))).toBe("September");
    expect(previousMonthName(monthlyWindow(new Date("2027-01-15T12:00:00Z"), "Asia/Kolkata"))).toBe("November");
  });
});
