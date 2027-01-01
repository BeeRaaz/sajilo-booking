import { afterEach, describe, expect, it, vi } from "vitest";

import { validFor } from "@/test/jwt";
import { fakeBackend } from "@/test/next-mocks";

import { refreshSession } from "./refresh-session";

afterEach(() => vi.unstubAllGlobals());

// Each test uses its own refresh token: successful answers are remembered
// briefly per token, and tests must not share that memory.
let counter = 0;
const freshToken = () => `refresh-token-${++counter}`;

describe("refreshSession", () => {
  it("returns the new tokens, and only the tokens", async () => {
    const access = validFor(900);
    const refresh = validFor(259_200);
    fakeBackend({
      "POST /auth/refresh": {
        body: {
          access_token: access,
          refresh_token: refresh,
          token_type: "bearer",
        },
      },
    });

    const result = await refreshSession(freshToken());

    expect(result).toEqual({
      ok: true,
      tokens: { access_token: access, refresh_token: refresh },
    });
  });

  it("presents the refresh token to the backend", async () => {
    const calls = fakeBackend({
      "POST /auth/refresh": { body: { access_token: "a", refresh_token: "r" } },
    });
    const token = freshToken();

    await refreshSession(token);

    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ refresh_token: token });
  });

  it("calls the backend once for simultaneous requests with the same token", async () => {
    const calls = fakeBackend({
      "POST /auth/refresh": { body: { access_token: "a", refresh_token: "r" } },
    });
    const token = freshToken();

    await Promise.all([
      refreshSession(token),
      refreshSession(token),
      refreshSession(token),
    ]);

    expect(calls).toHaveLength(1);
  });

  it("reports a refused token as rejected: that session is over", async () => {
    fakeBackend({
      "POST /auth/refresh": {
        status: 401,
        body: { detail: "Invalid refresh token" },
      },
    });

    expect(await refreshSession(freshToken())).toEqual({
      ok: false,
      reason: "rejected",
    });
  });

  it.each([[400], [403], [404], [422], [429], [500], [502], [503]])(
    "does not call a %i a rejection: it says nothing about the token",
    async (status) => {
      fakeBackend({ "POST /auth/refresh": { status, body: {} } });

      expect(await refreshSession(freshToken())).toEqual({
        ok: false,
        reason: "unavailable",
      });
    },
  );

  it("reports an unreachable backend as unavailable, not rejected", async () => {
    fakeBackend({ "POST /auth/refresh": new TypeError("fetch failed") });

    expect(await refreshSession(freshToken())).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it.each([
    ["an empty body", {}],
    ["only an access token", { access_token: "a" }],
    ["only a refresh token", { refresh_token: "r" }],
    ["a number for the access token", { access_token: 1, refresh_token: "r" }],
    ["null for the refresh token", { access_token: "a", refresh_token: null }],
    ["an error page's JSON", { message: "Bad gateway" }],
  ])("does not mistake a 200 with %s for a login", async (_name, body) => {
    fakeBackend({ "POST /auth/refresh": { status: 200, body } });

    expect(await refreshSession(freshToken())).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("treats a success with no body as unavailable", async () => {
    fakeBackend({ "POST /auth/refresh": { status: 200, body: undefined } });

    const result = await refreshSession(freshToken());

    expect(result.ok).toBe(false);
  });
});
