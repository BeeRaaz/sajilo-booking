/** 45 -> "45 min", 60 -> "1 h", 90 -> "1 h 30 min". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const DAY_LABELS: Record<string, string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

export function dayLabel(day: string): string {
  return DAY_LABELS[day] ?? day;
}

/** "09:00:00" -> "09:00": the API sends seconds, owners do not want them. */
export function formatClock(time: string): string {
  return time.slice(0, 5);
}

/**
 * When a booking starts and ends, as the business's own clock shows it, not
 * the viewer's: "Mon 5 Jan 2027" and "09:00–09:30".
 */
export function formatBookingTime(
  startsAt: string,
  endsAt: string,
  timeZone: string,
): { date: string; time: string } {
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const start = new Date(startsAt);
  const end = new Date(endsAt);

  return {
    date: date.format(start).replace(",", ""),
    time: `${clock.format(start)}–${clock.format(end)}`,
  };
}
