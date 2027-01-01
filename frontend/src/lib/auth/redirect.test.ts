import { describe, expect, it } from "vitest";

import { safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it.each([
    ["/dashboard"],
    ["/dashboard/businesses/42"],
    ["/dashboard?tab=bookings"],
    ["/dashboard#top"],
    ["/dashboard?next=/login"],
    ["/b/my-shop"],
    ["/"],
  ])("lets %s through unchanged", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    ["nothing", undefined],
    ["null", null],
    ["an empty string", ""],
    ["a list of values", ["/a", "/b"]],
  ])("falls back to the dashboard for %s", (_name, value) => {
    expect(safeNextPath(value)).toBe("/dashboard");
  });

  it.each([
    ["an absolute URL", "https://evil.example/phish"],
    ["a scheme-relative URL", "//evil.example"],
    ["a scheme-relative URL with a path", "//evil.example/dashboard"],
    ["a backslash variant", "/\\evil.example"],
    ["a double backslash", "\\\\evil.example"],
    ["a javascript URL", "javascript:alert(1)"],
    ["a data URL", "data:text/html,hi"],
    ["a relative path", "dashboard"],
    ["a dot path", "../admin"],
    ["a tab hidden inside", "/\t/evil.example"],
    ["a newline hidden inside", "/\n/evil.example"],
    ["a carriage return", "/\r/evil.example"],
    ["a null byte", "/dashboard\u0000"],
  ])("refuses %s", (_name, value) => {
    expect(safeNextPath(value)).toBe("/dashboard");
  });

  it.each([
    ["/login"],
    ["/login?next=/dashboard"],
    ["/signup"],
    ["/signup#form"],
  ])("does not send people back to %s", (path) => {
    expect(safeNextPath(path)).toBe("/dashboard");
  });

  it("does not confuse longer paths with the login page", () => {
    expect(safeNextPath("/login-help")).toBe("/login-help");
  });

  it("uses the fallback it is given", () => {
    expect(safeNextPath("https://evil.example", "/home")).toBe("/home");
  });
});
