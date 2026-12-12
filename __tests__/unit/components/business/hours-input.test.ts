import {
  closeTimeToInput,
  parseCloseTimeInput,
  parseOpenTimeInput,
  timeToInput,
} from "@/components/business/hours-input";

describe("hours editor time helpers", () => {
  it("round-trips an open-24-hours day: 24:00 shows as 00:00 and is saved back as 24:00", () => {
    expect(closeTimeToInput({ hours: 24, minutes: 0 })).toBe("00:00");
    expect(parseCloseTimeInput("00:00")).toEqual({ hours: 24, minutes: 0 });
  });

  it("leaves ordinary times alone", () => {
    expect(timeToInput({ hours: 9, minutes: 5 })).toBe("09:05");
    expect(closeTimeToInput({ hours: 21, minutes: 30 })).toBe("21:30");
    expect(parseCloseTimeInput("21:30")).toEqual({ hours: 21, minutes: 30 });
    expect(parseOpenTimeInput("00:00")).toEqual({ hours: 0, minutes: 0 });
  });

  it("rejects what is not a time, so a day is never saved with a broken value", () => {
    for (const bad of ["", "24:00", "9", "ab:cd", "12:60", "-1:00"]) {
      expect(parseOpenTimeInput(bad)).toBeNull();
      expect(parseCloseTimeInput(bad)).toBeNull();
    }
  });
});
