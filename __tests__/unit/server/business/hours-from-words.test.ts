import { hoursFromAnswer, type HoursAnswer } from "@/server/business/hours-from-words";

const row = (day: HoursAnswer["periods"][number]["day"], open: string, close: string) => ({ day, open, close });

describe("hoursFromAnswer: what the AI read from the owner's words", () => {
  it("builds one opening and closing time per day, Monday to Saturday, with Sunday left out", () => {
    const result = hoursFromAnswer({
      unclear: false,
      periods: [row("MON", "09:00", "21:00"), row("TUE", "09:00", "21:00"), row("SAT", "10:30", "20:00")],
    });
    expect(result).toEqual({
      ok: true,
      hours: {
        periods: [
          { openDay: "MONDAY", closeDay: "MONDAY", openTime: { hours: 9, minutes: 0 }, closeTime: { hours: 21, minutes: 0 } },
          { openDay: "TUESDAY", closeDay: "TUESDAY", openTime: { hours: 9, minutes: 0 }, closeTime: { hours: 21, minutes: 0 } },
          { openDay: "SATURDAY", closeDay: "SATURDAY", openTime: { hours: 10, minutes: 30 }, closeTime: { hours: 20, minutes: 0 } },
        ],
      },
    });
  });

  it("reads a closing time of 00:00 or 24:00 as the end of the day", () => {
    for (const close of ["00:00", "24:00"]) {
      const result = hoursFromAnswer({ unclear: false, periods: [row("FRI", "12:00", close)] });
      expect(result).toMatchObject({ ok: true, hours: { periods: [{ closeTime: { hours: 24, minutes: 0 } }] } });
    }
  });

  it("refuses text the AI says it could not read, and an answer with no days, rather than guessing", () => {
    expect(hoursFromAnswer({ unclear: true, periods: [row("MON", "09:00", "17:00")] })).toMatchObject({ ok: false });
    expect(hoursFromAnswer({ unclear: false, periods: [] })).toMatchObject({ ok: false });
  });

  it("refuses a time that is not a time, or a close that is not after the open", () => {
    expect(hoursFromAnswer({ unclear: false, periods: [row("MON", "9am", "17:00")] })).toMatchObject({ ok: false });
    expect(hoursFromAnswer({ unclear: false, periods: [row("MON", "25:00", "26:00")] })).toMatchObject({ ok: false });
    expect(hoursFromAnswer({ unclear: false, periods: [row("MON", "10:00", "09:00")] })).toMatchObject({ ok: false });
    expect(hoursFromAnswer({ unclear: false, periods: [row("MON", "09:60", "17:00")] })).toMatchObject({ ok: false });
  });

  it("refuses a split shift, which the one-time-per-day editor would lose, and says to set it on Google", () => {
    const result = hoursFromAnswer({ unclear: false, periods: [row("MON", "09:00", "13:00"), row("MON", "16:00", "21:00")] });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Google") });
  });
});
