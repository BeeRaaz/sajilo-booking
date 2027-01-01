import { describe, expect, it } from "vitest";

import { jwt } from "@/test/jwt";

import { REFRESH_MARGIN_SECONDS } from "./constants";
import { sessionState } from "./session-state";

const NOW = 1_800_000_000;
const access = (secondsLeft: number) => jwt(NOW + secondsLeft);
const refresh = jwt(NOW + 100_000);

describe("sessionState", () => {
  it("is valid with plenty of time left", () => {
    expect(
      sessionState({
        accessToken: access(600),
        refreshToken: refresh,
        nowSeconds: NOW,
      }),
    ).toBe("valid");
  });

  it("is valid without a refresh token, as long as the access token lasts", () => {
    expect(sessionState({ accessToken: access(600), nowSeconds: NOW })).toBe(
      "valid",
    );
  });

  it("refreshes early, inside the safety margin", () => {
    const state = sessionState({
      accessToken: access(REFRESH_MARGIN_SECONDS - 1),
      refreshToken: refresh,
      nowSeconds: NOW,
    });

    expect(state).toBe("needs-refresh");
  });

  it("treats exactly the margin as already too close", () => {
    const state = sessionState({
      accessToken: access(REFRESH_MARGIN_SECONDS),
      refreshToken: refresh,
      nowSeconds: NOW,
    });

    expect(state).toBe("needs-refresh");
  });

  it("is valid one second past the margin", () => {
    const state = sessionState({
      accessToken: access(REFRESH_MARGIN_SECONDS + 1),
      refreshToken: refresh,
      nowSeconds: NOW,
    });

    expect(state).toBe("valid");
  });

  it("needs a refresh once the access token has expired", () => {
    expect(
      sessionState({
        accessToken: access(-10),
        refreshToken: refresh,
        nowSeconds: NOW,
      }),
    ).toBe("needs-refresh");
  });

  it("needs a refresh when only the refresh token is left", () => {
    expect(sessionState({ refreshToken: refresh, nowSeconds: NOW })).toBe(
      "needs-refresh",
    );
  });

  it("treats an unreadable access token as expired", () => {
    expect(
      sessionState({
        accessToken: "garbage",
        refreshToken: refresh,
        nowSeconds: NOW,
      }),
    ).toBe("needs-refresh");
  });

  it.each([
    ["nothing at all", {}],
    ["an expired access token alone", { accessToken: access(-10) }],
    ["an unreadable access token alone", { accessToken: "garbage" }],
    ["an empty refresh token", { refreshToken: "" }],
  ])("is none with %s", (_name, cookies) => {
    expect(sessionState({ ...cookies, nowSeconds: NOW })).toBe("none");
  });
});
