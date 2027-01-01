/**
 * Current spellings of zones the runtime still lists under their old names
 * (it says "Asia/Katmandu", the world says "Asia/Kathmandu"). Without these,
 * people would not see the name they are looking for in the suggestions.
 */
const MODERN_NAMES = [
  "Asia/Kathmandu",
  "Asia/Kolkata",
  "Asia/Ho_Chi_Minh",
  "Asia/Yangon",
  "Europe/Kyiv",
  "America/Argentina/Buenos_Aires",
  "Atlantic/Faroe",
  "Pacific/Kanton",
  "America/Nuuk",
  "UTC",
];

/** Whether the runtime understands this name as a time zone at all. */
function runtimeKnows(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** Time zone names to suggest while typing ("Asia/Kathmandu", ...). */
export function supportedTimeZones(): string[] {
  const zones = new Set(Intl.supportedValuesOf("timeZone"));
  for (const name of MODERN_NAMES) {
    if (runtimeKnows(name)) zones.add(name);
  }
  return [...zones].sort();
}

// Each part starts with a capital: "Asia/Kathmandu", "UTC", "Etc/GMT+5". This
// rejects the common slips ("asia/kathmandu", "utc") and offsets ("+05:45"),
// which the runtime accepts but the API does not.
const ZONE_SHAPE = /^[A-Z][A-Za-z0-9_+-]*(\/[A-Z][A-Za-z0-9_+-]*)*$/;

/**
 * A quick, friendly check that `name` could be a time zone.
 *
 * Not the last word: the runtime's own list is not a reliable source of truth
 * (see above), so names that pass here are still checked by the API, whose
 * refusal is shown under the field.
 */
export function isTimeZone(name: string): boolean {
  return ZONE_SHAPE.test(name) && runtimeKnows(name);
}
