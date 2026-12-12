/**
 * Time-picker helpers for the hours editor. Pure and free of server modules, so the client editor
 * can use them. Google writes "open until the end of the day" as a closing time of 24:00, which a
 * browser time picker cannot hold.
 */

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

/** An opening time as picker text. */
export function timeToInput(time: { hours: number; minutes: number }): string {
  return `${pad(time.hours)}:${pad(time.minutes)}`;
}

/** A closing time as picker text: end of day (24:00) shows as 00:00, and is restored on save. */
export function closeTimeToInput(time: { hours: number; minutes: number }): string {
  return timeToInput({ hours: time.hours === 24 ? 0 : time.hours, minutes: time.minutes });
}

/** Read an opening time typed in a picker; null when it is not a time. */
export function parseOpenTimeInput(raw: string): { hours: number; minutes: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

/**
 * Read a closing time typed in a picker. Closing at 00:00 on the same day can only mean midnight, so it
 * is stored as 24:00 (never as a close before the open, which would silently lose the day).
 */
export function parseCloseTimeInput(raw: string): { hours: number; minutes: number } | null {
  const time = parseOpenTimeInput(raw);
  if (!time) return null;
  return time.hours === 0 && time.minutes === 0 ? { hours: 24, minutes: 0 } : time;
}
