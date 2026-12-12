import { readPostSchedule } from "@/server/posts/schedule-input";

const NOW = new Date("2026-11-16T05:00:00.000Z");

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("readPostSchedule", () => {
  it("is one unscheduled post when nothing is set", () => {
    expect(readPostSchedule(form({}), NOW)).toEqual({
      ok: true,
      repeat: "none",
      dates: [null],
    });
  });

  it("expands a weekly repeat into one date per post", () => {
    const result = readPostSchedule(
      form({
        scheduledFor: "2026-11-20T10:00:00.000Z",
        repeat: "weekly",
        occurrences: "3",
      }),
      NOW
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.dates).toHaveLength(3);
  });

  it("requires a start date to repeat", () => {
    expect(readPostSchedule(form({ repeat: "weekly" }), NOW)).toEqual({
      ok: false,
      error: "Pick a start date to repeat this post",
    });
  });

  it("rejects a schedule in the past", () => {
    const result = readPostSchedule(
      form({ scheduledFor: "2026-11-01T10:00:00.000Z" }),
      NOW
    );
    expect(result.ok).toBe(false);
  });

  it("rejects a series that runs past the allowed window", () => {
    const result = readPostSchedule(
      form({
        scheduledFor: "2026-12-01T10:00:00.000Z",
        repeat: "monthly",
        occurrences: "8",
      }),
      NOW
    );
    expect(result.ok).toBe(false);
  });
});
