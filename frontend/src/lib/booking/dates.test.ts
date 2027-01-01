import { describe, expect, it } from "vitest";

import {
  addDays,
  formatLongDate,
  formatSlotClock,
  isBookableDate,
  MAX_DAYS_AHEAD,
  todayIn,
} from "./dates";

describe("addDays", () => {
  it.each([
    ["2027-01-11", 1, "2027-01-12"],
    ["2027-01-31", 1, "2027-02-01"],
    ["2027-12-31", 1, "2028-01-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2027-02-28", 1, "2027-03-01"],
    ["2027-01-01", -1, "2026-12-31"],
    ["2027-01-11", 0, "2027-01-11"],
    ["2027-01-11", 60, "2027-03-12"],
  ])("%s plus %i days is %s", (start, days, expected) => {
    expect(addDays(start, days)).toBe(expected);
  });

  it.each([["2027-02-30"], ["2027-13-01"], ["soon"], [""], ["2027-1-5"]])(
    "refuses %j as a date",
    (text) => {
      expect(() => addDays(text, 1)).toThrow("Not a date");
    },
  );
});

describe("todayIn", () => {
  const moment = new Date("2027-01-04T20:00:00Z");

  it.each([
    ["UTC", "2027-01-04"],
    ["America/Los_Angeles", "2027-01-04"],
    ["Asia/Kathmandu", "2027-01-05"],
    ["Pacific/Kiritimati", "2027-01-05"],
  ])("at 20:00 UTC it is %s's %s", (zone, expected) => {
    expect(todayIn(zone, moment)).toBe(expected);
  });

  it("uses the business's calendar, not the visitor's", () => {
    // Just after midnight in Kathmandu, still the evening before in UTC.
    const lateEvening = new Date("2027-01-04T18:30:00Z");

    expect(todayIn("Asia/Kathmandu", lateEvening)).toBe("2027-01-05");
    expect(todayIn("UTC", lateEvening)).toBe("2027-01-04");
  });

  it("writes month and day with two digits", () => {
    expect(todayIn("UTC", new Date("2027-03-05T12:00:00Z"))).toBe("2027-03-05");
  });
});

describe("isBookableDate", () => {
  const today = "2027-01-11";

  it("accepts today", () => {
    expect(isBookableDate(today, today)).toBe(true);
  });

  it("accepts the last day the API allows", () => {
    expect(isBookableDate(addDays(today, MAX_DAYS_AHEAD), today)).toBe(true);
  });

  it("refuses the day after that", () => {
    expect(isBookableDate(addDays(today, MAX_DAYS_AHEAD + 1), today)).toBe(
      false,
    );
  });

  it("refuses yesterday", () => {
    expect(isBookableDate("2027-01-10", today)).toBe(false);
  });

  it.each([
    [""],
    ["abc"],
    ["2027-1-15"],
    ["2027-02-30"],
    ["2027-13-01"],
    ["15/01/2027"],
  ])("refuses %j", (text) => {
    expect(isBookableDate(text, today)).toBe(false);
  });

  it("agrees with the backend's 60 days", () => {
    expect(MAX_DAYS_AHEAD).toBe(60);
  });
});

describe("formatLongDate", () => {
  it.each([
    ["2027-01-11", "Monday 11 January 2027"],
    ["2028-02-29", "Tuesday 29 February 2028"],
    ["2027-12-31", "Friday 31 December 2027"],
  ])("writes %s as %s", (text, expected) => {
    expect(formatLongDate(text)).toBe(expected);
  });

  it("shows something that is not a date as it came", () => {
    expect(formatLongDate("soon")).toBe("soon");
  });
});

describe("formatSlotClock", () => {
  it.each([
    ["2027-01-11T03:15:00Z", "Asia/Kathmandu", "09:00"],
    ["2027-01-11T09:00:00Z", "Europe/London", "09:00"],
    ["2027-07-12T08:00:00Z", "Europe/London", "09:00"],
    ["2027-01-11T23:45:00Z", "UTC", "23:45"],
    ["2027-01-11T00:00:00Z", "UTC", "00:00"],
  ])("%s in %s is %s", (iso, zone, expected) => {
    expect(formatSlotClock(iso, zone)).toBe(expected);
  });
});
