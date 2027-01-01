import { describe, expect, it } from "vitest";

import { isTimeZone, supportedTimeZones } from "./timezones";

describe("supportedTimeZones", () => {
  const zones = supportedTimeZones();

  it("lists the zones businesses are likely to use, under their current names", () => {
    expect(zones).toEqual(
      expect.arrayContaining([
        "Asia/Kathmandu",
        "Asia/Kolkata",
        "Europe/London",
        "America/New_York",
        "UTC",
      ]),
    );
  });

  it("still lists what the runtime itself lists", () => {
    expect(zones).toEqual(
      expect.arrayContaining(["Australia/Sydney", "Asia/Dhaka"]),
    );
  });

  it("has no repeats and is sorted, so the suggestions read well", () => {
    expect(new Set(zones).size).toBe(zones.length);
    expect(zones).toEqual([...zones].sort());
  });

  it("is a real list, not a handful", () => {
    expect(zones.length).toBeGreaterThan(300);
  });

  it("only suggests names the check below accepts", () => {
    expect(zones.filter((zone) => !isTimeZone(zone))).toEqual([]);
  });
});

describe("isTimeZone", () => {
  it.each([
    ["UTC"],
    ["Asia/Kathmandu"],
    ["Asia/Katmandu"],
    ["Europe/London"],
    ["America/Argentina/Buenos_Aires"],
    ["Pacific/Auckland"],
    ["US/Pacific"],
    ["Etc/GMT+5"],
  ])("accepts %s", (name) => {
    expect(isTimeZone(name)).toBe(true);
  });

  it.each([
    ["an empty string", ""],
    ["lower case", "utc"],
    ["a lower-case city", "asia/kathmandu"],
    ["a lower-case region", "asia/Kathmandu"],
    ["an offset", "+05:45"],
    ["a city without its region", "Kathmandu"],
    ["a made-up zone", "Mars/Olympus"],
    ["a trailing slash", "Asia/Kathmandu/"],
    ["a leading slash", "/Asia/Kathmandu"],
    ["a trailing space", "Asia/Kathmandu "],
    ["a double slash", "Asia//Kathmandu"],
    ["a path trick", "Asia/../Kathmandu"],
  ])("refuses %s", (_name, name) => {
    expect(isTimeZone(name)).toBe(false);
  });
});
