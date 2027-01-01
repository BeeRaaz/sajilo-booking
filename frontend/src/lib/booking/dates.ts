/**
 * Calendar dates as clients pick them: "2027-01-11", the day on the
 * business's own wall clock, never a moment in time.
 */

/** How far ahead the API lets anyone book. Keep in step with the backend. */
export const MAX_DAYS_AHEAD = 60;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date at UTC midnight, or null ("2027-02-30" is not one). */
function parseDate(text: string): Date | null {
  const match = DATE.exec(text);
  if (!match) return null;

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  const real =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return real ? date : null;
}

export function addDays(text: string, days: number): string {
  const date = parseDate(text);
  if (!date) throw new Error(`Not a date: ${text}`);

  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Today's date where the business is, which may not be where the visitor is. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Today up to MAX_DAYS_AHEAD days from now: what the API will accept. */
export function isBookableDate(text: string, today: string): boolean {
  if (!parseDate(text)) return false;
  return text >= today && text <= addDays(today, MAX_DAYS_AHEAD);
}

/** "2027-01-11" -> "Monday 11 January 2027". */
export function formatLongDate(text: string): string {
  const date = parseDate(text);
  if (!date) return text;

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(date)
    .replace(",", "");
}

/** The time a slot starts, on the business's clock: "09:30". */
export function formatSlotClock(startsAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(startsAt));
}
