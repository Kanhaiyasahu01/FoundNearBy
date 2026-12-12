import { REPORT_MONTHS_SHOWN, parseReportMonth, reportMonthOptions } from "@/server/local-intel-app/report-months";

const IST = "Asia/Kolkata";
const lastComplete = { year: 2026, month: 10 };
const keys = (list: ReturnType<typeof reportMonthOptions>) => list.map((m) => m.key);

describe("reportMonthOptions", () => {
  it("lists the months from the last complete one back to the month of the first scan, newest first", () => {
    const options = reportMonthOptions({ lastComplete, firstScanAt: new Date("2026-08-14T10:00:00Z"), timeZone: IST });
    expect(keys(options)).toEqual(["2026-10", "2026-09", "2026-08"]);
    expect(options[0]).toEqual({ key: "2026-10", year: 2026, month: 10, label: "October 2026" });
  });

  it("offers nothing before the first scan, because there is no heat map to show there", () => {
    const options = reportMonthOptions({ lastComplete, firstScanAt: new Date("2026-10-02T10:00:00Z"), timeZone: IST });
    expect(keys(options)).toEqual(["2026-10"]);
  });

  it("offers nothing when no scan has finished", () => {
    expect(reportMonthOptions({ lastComplete, firstScanAt: null, timeZone: IST })).toEqual([]);
  });

  it("offers nothing when the first scan is this month, which is not complete yet", () => {
    expect(reportMonthOptions({ lastComplete, firstScanAt: new Date("2026-11-20T10:00:00Z"), timeZone: IST })).toEqual([]);
  });

  it("goes back at most twelve months, across the year change", () => {
    const options = reportMonthOptions({ lastComplete: { year: 2027, month: 2 }, firstScanAt: new Date("2020-01-01T00:00:00Z"), timeZone: IST });
    expect(options).toHaveLength(REPORT_MONTHS_SHOWN);
    expect(options[0].key).toBe("2027-02");
    expect(options[1].key).toBe("2027-01");
    expect(options[2].key).toBe("2026-12");
    expect(options[11].key).toBe("2026-03");
  });

  it("places the first scan in its month by the business's own time zone, not UTC", () => {
    // 20:00 UTC on 31 August is already 1 September in India, so September is the first month with a scan there.
    const firstScanAt = new Date("2026-08-31T20:00:00Z");
    expect(keys(reportMonthOptions({ lastComplete, firstScanAt, timeZone: IST }))).toEqual(["2026-10", "2026-09"]);
    expect(keys(reportMonthOptions({ lastComplete, firstScanAt, timeZone: "UTC" }))).toEqual(["2026-10", "2026-09", "2026-08"]);
  });
});

describe("parseReportMonth", () => {
  const options = reportMonthOptions({ lastComplete, firstScanAt: new Date("2026-08-14T10:00:00Z"), timeZone: IST });

  it("finds the option a YYYY-MM value names", () => {
    expect(parseReportMonth("2026-09", options)?.label).toBe("September 2026");
    expect(parseReportMonth(["2026-08", "2026-09"], options)?.key).toBe("2026-08");
  });

  it.each([undefined, null, "", "2026-07", "2026-11", "2027-01", "2026-13", "2026-9", "26-09", "2026/09", "2026-09-01", "../x", 202609, {}, " 2026-09"])(
    "gives nothing for %p, so the report falls back to the latest",
    (raw) => {
      expect(parseReportMonth(raw, options)).toBeNull();
    },
  );

  it("gives nothing when there are no months to open", () => {
    expect(parseReportMonth("2026-09", [])).toBeNull();
  });
});
