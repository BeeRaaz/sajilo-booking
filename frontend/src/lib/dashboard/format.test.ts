import { describe, expect, it } from "vitest";

import {
  dayLabel,
  formatBookingTime,
  formatClock,
  formatDuration,
} from "./format";

describe("formatDuration", () => {
  it.each([
    [1, "1 min"],
    [5, "5 min"],
    [45, "45 min"],
    [59, "59 min"],
    [60, "1 h"],
    [61, "1 h 1 min"],
    [90, "1 h 30 min"],
    [120, "2 h"],
    [1440, "24 h"],
  ])("%i minutes reads as %s", (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });
});

describe("dayLabel", () => {
  it.each([
    ["monday", "Monday"],
    ["sunday", "Sunday"],
  ])("writes %s as %s", (day, label) => {
    expect(dayLabel(day)).toBe(label);
  });

  it("shows a day it does not know as it came", () => {
    expect(dayLabel("someday")).toBe("someday");
  });
});

describe("formatClock", () => {
  it.each([
    ["09:00:00", "09:00"],
    ["23:59:00", "23:59"],
    ["00:00:00", "00:00"],
    ["09:30", "09:30"],
  ])("writes %s as %s", (time, expected) => {
    expect(formatClock(time)).toBe(expected);
  });
});

describe("formatBookingTime", () => {
  it("shows the time on the business's clock, not UTC", () => {
    // 04:15 UTC is 10:00 in Kathmandu (UTC+5:45).
    expect(
      formatBookingTime(
        "2027-01-04T04:15:00Z",
        "2027-01-04T04:45:00Z",
        "Asia/Kathmandu",
      ),
    ).toEqual({ date: "Mon 4 Jan 2027", time: "10:00–10:30" });
  });

  it("moves to the next day when the business's clock does", () => {
    // 20:00 UTC is already the next morning in Kathmandu.
    expect(
      formatBookingTime(
        "2027-01-04T20:00:00Z",
        "2027-01-04T20:30:00Z",
        "Asia/Kathmandu",
      ).date,
    ).toBe("Tue 5 Jan 2027");
  });

  it("goes back a day for a business west of UTC", () => {
    // 04:00 UTC is still the evening of the 3rd in Los Angeles (UTC-8). This
    // differs from both UTC and Kathmandu, so it holds wherever tests run.
    expect(
      formatBookingTime(
        "2027-01-04T04:00:00Z",
        "2027-01-04T04:30:00Z",
        "America/Los_Angeles",
      ),
    ).toEqual({ date: "Sun 3 Jan 2027", time: "20:00–20:30" });
  });

  it("follows daylight saving", () => {
    const winter = formatBookingTime(
      "2027-01-04T09:00:00Z",
      "2027-01-04T09:30:00Z",
      "Europe/London",
    );
    const summer = formatBookingTime(
      "2027-07-05T09:00:00Z",
      "2027-07-05T09:30:00Z",
      "Europe/London",
    );

    expect(winter.time).toBe("09:00–09:30");
    expect(summer.time).toBe("10:00–10:30");
  });

  it("uses 24-hour time and never writes 24:00", () => {
    const { time } = formatBookingTime(
      "2027-01-04T18:45:00Z",
      "2027-01-04T19:15:00Z",
      "UTC",
    );

    expect(time).toBe("18:45–19:15");
    expect(
      formatBookingTime("2027-01-04T23:30:00Z", "2027-01-05T00:00:00Z", "UTC")
        .time,
    ).toBe("23:30–00:00");
  });
});
