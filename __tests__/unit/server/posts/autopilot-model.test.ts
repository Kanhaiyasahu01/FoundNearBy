import {
  AUTOPILOT_MAX_WAITING,
  DEFAULT_POST_AUTOPILOT,
  parsePostAutopilot,
  parsePostAutopilotForm,
  planAutopilotSlots,
  zonedWallTimeToUtc,
  type PostAutopilotConfig,
} from "@/server/posts/autopilot-model";

function config(over: Partial<PostAutopilotConfig> = {}): PostAutopilotConfig {
  return { ...DEFAULT_POST_AUTOPILOT, enabled: true, ...over };
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

// Mon 16 Nov 2026, 05:00 UTC = 10:30 in Kolkata.
const NOW = new Date("2026-11-16T05:00:00.000Z");

describe("zonedWallTimeToUtc", () => {
  it("converts a Kolkata wall time (UTC+5:30, no DST)", () => {
    expect(
      zonedWallTimeToUtc({ y: 2026, m: 11, d: 20 }, 10, "Asia/Kolkata").toISOString()
    ).toBe("2026-11-20T04:30:00.000Z");
  });

  it("follows daylight saving in New York", () => {
    expect(
      zonedWallTimeToUtc({ y: 2026, m: 7, d: 1 }, 10, "America/New_York").toISOString()
    ).toBe("2026-07-01T14:00:00.000Z");
    expect(
      zonedWallTimeToUtc({ y: 2026, m: 12, d: 1 }, 10, "America/New_York").toISOString()
    ).toBe("2026-12-01T15:00:00.000Z");
  });
});

describe("parsePostAutopilot", () => {
  it("is off by default and for unreadable data", () => {
    expect(parsePostAutopilot(null).enabled).toBe(false);
    expect(parsePostAutopilot("garbage").enabled).toBe(false);
    expect(parsePostAutopilot({ enabled: true, ahead: 99 })).toEqual(
      DEFAULT_POST_AUTOPILOT
    );
  });

  it("keeps a valid stored config", () => {
    const stored = config({ cadence: "monthly", hour: 18, ahead: 3, brief: "Diwali" });
    expect(parsePostAutopilot(stored)).toEqual(stored);
  });
});

describe("parsePostAutopilotForm", () => {
  const valid = {
    enabled: "on",
    cadence: "weekly",
    hour: "9",
    timeZone: "Asia/Kolkata",
    ahead: "2",
    brief: "  monsoon   care ",
  };

  it("reads a valid form and tidies the topic", () => {
    const result = parsePostAutopilotForm(form(valid));
    expect(result).toMatchObject({
      ok: true,
      config: { enabled: true, hour: 9, ahead: 2, brief: "monsoon care" },
    });
  });

  it("treats a missing checkbox as off and a blank topic as none", () => {
    const rest: Record<string, string> = { ...valid, brief: "  " };
    delete rest.enabled;
    const result = parsePostAutopilotForm(form(rest));
    expect(result).toMatchObject({ ok: true, config: { enabled: false, brief: null } });
  });

  it.each([
    ["cadence", "daily"],
    ["hour", "24"],
    ["ahead", "9"],
    ["timeZone", "Mars/Olympus"],
  ])("rejects an unoffered %s (%s)", (field, value) => {
    expect(parsePostAutopilotForm(form({ ...valid, [field]: value })).ok).toBe(false);
  });
});

describe("planAutopilotSlots", () => {
  it("plans nothing while disabled", () => {
    expect(
      planAutopilotSlots({
        config: config({ enabled: false }),
        state: { scheduledTimes: [], waitingCount: 0 },
        now: NOW,
      })
    ).toEqual([]);
  });

  it("starts tomorrow when today's slot is too close, then steps by the cadence", () => {
    // Local 10:00 today (04:30Z) is already past, so the first slot is tomorrow.
    const slots = planAutopilotSlots({
      config: config({ ahead: 3, cadence: "weekly", hour: 10 }),
      state: { scheduledTimes: [], waitingCount: 0 },
      now: NOW,
    });
    expect(slots.map((s) => s.toISOString())).toEqual([
      "2026-11-17T04:30:00.000Z",
      "2026-11-24T04:30:00.000Z",
      "2026-12-01T04:30:00.000Z",
    ]);
  });

  it("uses today's slot when it is still comfortably ahead", () => {
    const slots = planAutopilotSlots({
      config: config({ ahead: 1, hour: 18 }),
      state: { scheduledTimes: [], waitingCount: 0 },
      now: NOW,
    });
    expect(slots[0].toISOString()).toBe("2026-11-16T12:30:00.000Z");
  });

  it("only fills what is missing, after the last scheduled post", () => {
    const existing = [
      new Date("2026-11-17T04:30:00.000Z"),
      new Date("2026-11-24T04:30:00.000Z"),
    ];
    const slots = planAutopilotSlots({
      config: config({ ahead: 3, cadence: "weekly" }),
      state: { scheduledTimes: existing, waitingCount: 0 },
      now: NOW,
    });
    expect(slots.map((s) => s.toISOString())).toEqual(["2026-12-01T04:30:00.000Z"]);
  });

  it("is a no-op when enough posts are already ahead (idempotent)", () => {
    const slots = planAutopilotSlots({
      config: config({ ahead: 2 }),
      state: {
        scheduledTimes: [
          new Date("2026-11-17T04:30:00.000Z"),
          new Date("2026-11-24T04:30:00.000Z"),
        ],
        waitingCount: 2,
      },
      now: NOW,
    });
    expect(slots).toEqual([]);
  });

  it("ignores posts whose time already passed", () => {
    const slots = planAutopilotSlots({
      config: config({ ahead: 1 }),
      state: { scheduledTimes: [new Date("2026-11-10T04:30:00.000Z")], waitingCount: 0 },
      now: NOW,
    });
    expect(slots).toHaveLength(1);
  });

  it("clamps monthly steps to the end of the month", () => {
    const slots = planAutopilotSlots({
      config: config({ ahead: 2, cadence: "monthly" }),
      state: {
        scheduledTimes: [new Date("2027-01-31T04:30:00.000Z")],
        waitingCount: 0,
      },
      now: NOW,
    });
    expect(slots[0].toISOString()).toBe("2027-02-28T04:30:00.000Z");
  });

  it("stops drafting when too many posts already wait for the owner", () => {
    expect(
      planAutopilotSlots({
        config: config(),
        state: { scheduledTimes: [], waitingCount: AUTOPILOT_MAX_WAITING },
        now: NOW,
      })
    ).toEqual([]);
  });
});
