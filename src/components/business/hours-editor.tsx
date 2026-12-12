"use client";

import { useState } from "react";
import {
  closeTimeToInput,
  parseCloseTimeInput,
  parseOpenTimeInput,
  timeToInput,
} from "@/components/business/hours-input";
import type {
  GbpRegularHours,
  GbpWeekday,
} from "@/server/channels/gbp/types";

/** Keep serialization in the client leaf so we never pull server modules here. */
function serializeHours(hours: GbpRegularHours): string {
  return JSON.stringify(hours);
}

const DAYS: { id: GbpWeekday; label: string }[] = [
  { id: "MONDAY", label: "Mon" },
  { id: "TUESDAY", label: "Tue" },
  { id: "WEDNESDAY", label: "Wed" },
  { id: "THURSDAY", label: "Thu" },
  { id: "FRIDAY", label: "Fri" },
  { id: "SATURDAY", label: "Sat" },
  { id: "SUNDAY", label: "Sun" },
];

type DayState = {
  open: boolean;
  openTime: string;
  closeTime: string;
};


function initialState(hours: GbpRegularHours | null): Record<GbpWeekday, DayState> {
  const base = Object.fromEntries(
    DAYS.map((d) => [
      d.id,
      { open: false, openTime: "09:00", closeTime: "18:00" },
    ])
  ) as Record<GbpWeekday, DayState>;

  for (const period of hours?.periods ?? []) {
    if (period.openDay !== period.closeDay) continue;
    base[period.openDay] = {
      open: true,
      openTime: timeToInput(period.openTime),
      // 24:00 (open until the end of the day) shows as 00:00 and is saved back as 24:00.
      closeTime: closeTimeToInput(period.closeTime),
    };
  }
  return base;
}

function toHours(state: Record<GbpWeekday, DayState>): GbpRegularHours | null {
  const periods = [];
  for (const day of DAYS) {
    const row = state[day.id];
    if (!row.open) continue;
    const openTime = parseOpenTimeInput(row.openTime);
    const closeTime = parseCloseTimeInput(row.closeTime);
    if (!openTime || !closeTime) continue;
    periods.push({
      openDay: day.id,
      closeDay: day.id,
      openTime,
      closeTime,
    });
  }
  return periods.length > 0 ? { periods } : null;
}

/**
 * Weekday open/close editor. Writes JSON into a hidden `regularHours` field for
 * the parent profile form. Same-day periods only (simple phone UX).
 */
export function HoursEditor({
  defaultHours,
}: {
  defaultHours: GbpRegularHours | null;
}) {
  const [state, setState] = useState(() => initialState(defaultHours));
  const hours = toHours(state);
  const json = hours ? serializeHours(hours) : "";

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="regularHours" value={json} />
      {DAYS.map((day) => {
        const row = state[day.id];
        return (
          <div
            key={day.id}
            className="flex min-h-12 flex-wrap items-center gap-2 rounded-2xl border border-line px-3 py-2"
          >
            <label className="flex min-h-11 min-w-[4.5rem] items-center gap-2 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                checked={row.open}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    [day.id]: { ...prev[day.id], open: e.target.checked },
                  }))
                }
                className="size-5 rounded border-line accent-ink"
              />
              {day.label}
            </label>
            {row.open ? (
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <input
                  type="time"
                  value={row.openTime}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      [day.id]: { ...prev[day.id], openTime: e.target.value },
                    }))
                  }
                  className="h-11 min-w-[7rem] flex-1 rounded-xl border border-line bg-card px-3 text-base text-ink"
                />
                <span className="text-xs text-brand-muted">to</span>
                <input
                  type="time"
                  value={row.closeTime}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      [day.id]: { ...prev[day.id], closeTime: e.target.value },
                    }))
                  }
                  className="h-11 min-w-[7rem] flex-1 rounded-xl border border-line bg-card px-3 text-base text-ink"
                />
              </div>
            ) : (
              <span className="text-xs text-brand-muted">Closed</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
