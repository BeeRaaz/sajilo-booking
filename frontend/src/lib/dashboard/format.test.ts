import { describe, expect, it } from "vitest";

import { formatDuration } from "./format";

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
