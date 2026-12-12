import { parsePostScheduleInput } from "@/server/posts/payload";
import {
  expandPostSchedule,
  parsePostRepeat,
  validatePostSeriesWindow,
  type PostRepeat,
} from "@/server/posts/recurrence";

export type PostScheduleResult =
  | { ok: true; repeat: PostRepeat; dates: (Date | null)[] }
  | { ok: false; error: string };

/**
 * Read the composer's schedule fields (start time, repeat, count) into the list
 * of publish times, one entry per post (`[null]` = one post, no schedule).
 * Shared by the manual and AI-drafted paths so both apply the same rules.
 * Pure: takes the form, does no I/O.
 */
export function readPostSchedule(
  formData: FormData,
  now = new Date()
): PostScheduleResult {
  const schedule = parsePostScheduleInput(formData.get("scheduledFor"), now);
  if (!schedule.ok) return { ok: false, error: schedule.error };

  const repeat = parsePostRepeat(formData.get("repeat"));
  if (repeat !== "none" && !schedule.value) {
    return { ok: false, error: "Pick a start date to repeat this post" };
  }

  const occurrencesRaw = Number(formData.get("occurrences"));
  const dates = schedule.value
    ? expandPostSchedule(
        new Date(schedule.value),
        repeat,
        Number.isFinite(occurrencesRaw) ? occurrencesRaw : 1
      )
    : [null];

  if (repeat !== "none") {
    const window = validatePostSeriesWindow(
      dates.filter((d): d is Date => d !== null),
      now
    );
    if (!window.ok) return { ok: false, error: window.error };
  }
  return { ok: true, repeat, dates };
}
