import { z } from "zod";
import { canEditHoursInApp, regularHoursSchema } from "@/server/business/hours";
import type { GbpRegularHours, GbpWeekday } from "@/server/channels/gbp/types";

/**
 * Turning what the AI read from the owner's own words into weekly hours. Pure: no model call here.
 *
 * AI cannot know a business's opening hours, so it only RESTATES what the owner typed ("Mon to Sat 9 to 9, Sunday
 * closed"); it never fills a day the owner did not mention. Everything it returns is checked here and then shown in
 * the editor for the owner to read and change before anything is proposed, and the usual approval still follows.
 */

const DAY_CODES = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
const DAY_OF: Record<(typeof DAY_CODES)[number], GbpWeekday> = {
  MON: "MONDAY",
  TUE: "TUESDAY",
  WED: "WEDNESDAY",
  THU: "THURSDAY",
  FRI: "FRIDAY",
  SAT: "SATURDAY",
  SUN: "SUNDAY",
};

/** What the model answers: one row per OPEN period, times as 24-hour "HH:MM". */
export const hoursAnswerSchema = z.object({
  /** True when the owner's words were too unclear to read (no day or no time given). */
  unclear: z.boolean(),
  periods: z
    .array(
      z.object({
        day: z.enum(DAY_CODES),
        open: z.string().max(5),
        close: z.string().max(5),
      })
    )
    .max(21),
});
export type HoursAnswer = z.infer<typeof hoursAnswerSchema>;

/** The JSON schema sent to the model (the same shape as `hoursAnswerSchema`). */
export const hoursAnswerJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["unclear", "periods"],
  properties: {
    unclear: { type: "boolean", description: "true if the text does not say which days and what times" },
    periods: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["day", "open", "close"],
        properties: {
          day: { type: "string", enum: [...DAY_CODES] },
          open: { type: "string", description: "Opening time, 24-hour HH:MM" },
          close: { type: "string", description: "Closing time, 24-hour HH:MM. Use 24:00 for midnight" },
        },
      },
    },
  },
} as const;

function readTime(raw: string, allowMidnight: boolean): { hours: number; minutes: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59) return null;
  if (hours === 24 && minutes === 0 && allowMidnight) return { hours, minutes };
  return hours <= 23 ? { hours, minutes } : null;
}

export type HoursFromWords = { ok: true; hours: GbpRegularHours } | { ok: false; error: string };

/**
 * Check the model's answer and build hours the editor can hold: one opening and closing time per day, the close
 * after the open (00:00 counts as midnight), every time a real time. An unclear text, a day given twice (a split
 * shift) or any bad row is refused with a plain message, never repaired by guessing.
 */
export function hoursFromAnswer(answer: HoursAnswer): HoursFromWords {
  if (answer.unclear || answer.periods.length === 0) {
    return { ok: false, error: "I could not read the days and times. Write them like: Mon to Sat 9am to 9pm, Sunday closed." };
  }
  const periods: GbpRegularHours["periods"][number][] = [];
  for (const row of answer.periods) {
    const open = readTime(row.open, false);
    const closeRaw = readTime(row.close, true);
    if (!open || !closeRaw) return { ok: false, error: "I could not read one of the times. Check them and try again." };
    // 00:00 as a closing time can only mean the end of the day.
    const close = closeRaw.hours === 0 && closeRaw.minutes === 0 ? { hours: 24, minutes: 0 } : closeRaw;
    const openMinutes = open.hours * 60 + open.minutes;
    const closeMinutes = close.hours * 60 + close.minutes;
    if (closeMinutes <= openMinutes) {
      return { ok: false, error: "A closing time has to be later than the opening time the same day. For hours past midnight, set them on Google." };
    }
    const day = DAY_OF[row.day];
    periods.push({ openDay: day, closeDay: day, openTime: open, closeTime: close });
  }
  const hours = { periods };
  if (!regularHoursSchema.safeParse(hours).success) return { ok: false, error: "Those hours do not look right. Check them and try again." };
  if (!canEditHoursInApp(hours)) {
    return { ok: false, error: "A day has two sets of times (a lunch break). The app holds one opening and closing time per day, so set split hours on Google." };
  }
  return { ok: true, hours };
}
