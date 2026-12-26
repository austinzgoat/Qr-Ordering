import type { Day, Restaurant } from "./types.ts";

export type Opening =
  | { open: true }
  /** `day` counts from Monday = 0. Left out when nobody has said when it opens again. */
  | { open: false; message: string; opens?: { day: number; time: string } | { date: string } };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The date, weekday (Monday = 0) and time on the clock in the restaurant. */
export function localTime(now: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((candidate) => candidate.type === type)!.value;
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    weekday: WEEKDAYS.indexOf(part("weekday")),
    time: `${part("hour")}:${part("minute")}`,
  };
}

const pastMidnight = (day: Day) => day.to <= day.from;

export function openingOf({ hours, closure, timeZone }: Pick<Restaurant, "hours" | "closure" | "timeZone">, now: number): Opening {
  const { date, weekday, time } = localTime(now, timeZone);
  if (closure && (!closure.until || date < closure.until)) {
    return { open: false, message: closure.message, ...(closure.until && { opens: { date: closure.until } }) };
  }
  if (!hours) return { open: true };
  const today = hours[weekday];
  const yesterday = hours[(weekday + 6) % 7];
  if (yesterday && pastMidnight(yesterday) && time < yesterday.to) return { open: true };
  if (today && time >= today.from && (pastMidnight(today) || time < today.to)) return { open: true };
  for (let ahead = 0; ahead <= 7; ahead++) {
    const day = (weekday + ahead) % 7;
    const next = hours[day];
    if (next && (ahead > 0 || time < next.from)) return { open: false, message: "", opens: { day, time: next.from } };
  }
  return { open: false, message: "" };
}
