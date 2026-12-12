import {
  DEFAULT_PROFILE_IMPROVEMENTS,
  parseProfileImprovements,
  parseProfileImprovementsForm,
  runWindowStart,
} from "@/server/improvements/settings-model";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("profile improvements settings", () => {
  it("is off by default, and unreadable stored data is off, never half-on", () => {
    expect(DEFAULT_PROFILE_IMPROVEMENTS.enabled).toBe(false);
    expect(parseProfileImprovements(null).enabled).toBe(false);
    expect(parseProfileImprovements("garbage").enabled).toBe(false);
    expect(parseProfileImprovements({ enabled: true, cadence: "yearly" }).enabled).toBe(false);
    expect(parseProfileImprovements({ enabled: true, cadence: "monthly", attributes: false })).toEqual({
      enabled: true,
      cadence: "monthly",
      description: true,
      attributes: false,
      // Saved before services existed: reads as on, never as missing.
      services: true,
    });
  });

  it("reads the form, and refuses forged values or an empty choice", () => {
    expect(parseProfileImprovementsForm(form({ enabled: "on", cadence: "weekly", description: "on" }))).toEqual({
      ok: true,
      config: { enabled: true, cadence: "weekly", description: true, attributes: false, services: false },
    });
    // Services alone is a valid choice.
    expect(parseProfileImprovementsForm(form({ enabled: "on", cadence: "weekly", services: "on" })).ok).toBe(true);
    expect(parseProfileImprovementsForm(form({ enabled: "on", cadence: "hourly", description: "on" })).ok).toBe(false);
    // On, but nothing chosen to improve.
    expect(parseProfileImprovementsForm(form({ enabled: "on", cadence: "weekly" })).ok).toBe(false);
    // Off with nothing ticked is fine: it just saves "off".
    expect(parseProfileImprovementsForm(form({ cadence: "weekly" })).ok).toBe(true);
  });
});

describe("runWindowStart: which finished run counts for this cycle", () => {
  const weekStart = new Date("2026-11-23T00:00:00.000Z");
  const day = 24 * 60 * 60 * 1000;

  it("counts this week, the last 2 weeks, or the last 4 weeks by cadence", () => {
    expect(runWindowStart(weekStart, "weekly").getTime()).toBe(weekStart.getTime());
    expect(runWindowStart(weekStart, "biweekly").getTime()).toBe(weekStart.getTime() - 7 * day);
    expect(runWindowStart(weekStart, "monthly").getTime()).toBe(weekStart.getTime() - 21 * day);
  });
});
