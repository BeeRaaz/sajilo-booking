import { describe, expect, it } from "vitest";

import { jwt } from "@/test/jwt";

import { secondsLeft, sessionCookies, tokenExpiry } from "./tokens";

const NOW = 1_800_000_000;

describe("tokenExpiry", () => {
  it("reads the expiry from a token", () => {
    expect(tokenExpiry(jwt(NOW + 900))).toBe(NOW + 900);
  });

  it("reads payloads that need URL-safe base64 characters", () => {
    // Characters that encode to "-" and "_" in base64url.
    const token = jwt(NOW, { note: "???>>>~~~" });

    expect(tokenExpiry(token)).toBe(NOW);
  });

  it.each([
    ["an empty string", ""],
    ["no dots", "abc"],
    ["two parts", "a.b"],
    ["four parts", "a.b.c.d"],
    ["a payload that is not base64", "a.%%%.c"],
    [
      "a payload that is not JSON",
      `a.${Buffer.from("nope").toString("base64url")}.c`,
    ],
    [
      "a payload that is a string",
      `a.${Buffer.from('"text"').toString("base64url")}.c`,
    ],
    [
      "a payload that is null",
      `a.${Buffer.from("null").toString("base64url")}.c`,
    ],
    [
      "a payload that is an array",
      `a.${Buffer.from("[1]").toString("base64url")}.c`,
    ],
    ["no exp", jwt(undefined)],
    ["an exp that is a string", jwt(undefined, { exp: "soon" })],
    ["an exp that is null", jwt(undefined, { exp: null })],
    // JSON turns 1e999 into Infinity.
    [
      "an exp too big to be a number",
      `a.${Buffer.from('{"exp":1e999}').toString("base64url")}.c`,
    ],
  ])("gives null for %s", (_name, token) => {
    expect(tokenExpiry(token)).toBeNull();
  });
});

describe("secondsLeft", () => {
  it("counts down to the expiry", () => {
    expect(secondsLeft(jwt(NOW + 100), NOW)).toBe(100);
  });

  it("goes negative once expired", () => {
    expect(secondsLeft(jwt(NOW - 5), NOW)).toBe(-5);
  });

  it("rounds down to whole seconds", () => {
    expect(secondsLeft(jwt(NOW + 100), NOW + 0.4)).toBe(99);
  });

  it("is null for an unreadable token", () => {
    expect(secondsLeft("garbage", NOW)).toBeNull();
  });
});

describe("sessionCookies", () => {
  const tokens = {
    access_token: jwt(NOW + 900),
    refresh_token: jwt(NOW + 259_200),
  };

  it("makes one cookie per token, each living as long as its token", () => {
    const cookies = sessionCookies(tokens, { nowSeconds: NOW, secure: false });

    expect(cookies?.map((c) => [c.name, c.value, c.options.maxAge])).toEqual([
      ["sb_access", tokens.access_token, 900],
      ["sb_refresh", tokens.refresh_token, 259_200],
    ]);
  });

  it("keeps the cookies away from scripts and other sites", () => {
    const cookies = sessionCookies(tokens, { nowSeconds: NOW, secure: true });

    for (const cookie of cookies ?? []) {
      expect(cookie.options).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: true,
      });
    }
  });

  it("only sets Secure when asked (plain http on a laptop has no TLS)", () => {
    const cookies = sessionCookies(tokens, { nowSeconds: NOW, secure: false });

    expect(cookies?.every((c) => c.options.secure === false)).toBe(true);
  });

  it.each([
    ["an unreadable access token", { ...tokens, access_token: "garbage" }],
    ["an unreadable refresh token", { ...tokens, refresh_token: "garbage" }],
    ["an expired access token", { ...tokens, access_token: jwt(NOW - 1) }],
    ["an expired refresh token", { ...tokens, refresh_token: jwt(NOW - 1) }],
    ["a token expiring right now", { ...tokens, access_token: jwt(NOW) }],
  ])("stores nothing for %s", (_name, bad) => {
    expect(sessionCookies(bad, { nowSeconds: NOW, secure: false })).toBeNull();
  });
});
