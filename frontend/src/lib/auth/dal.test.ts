import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validFor } from "@/test/jwt";
import {
  cookieStore,
  fakeBackend,
  fakeRedirect,
  outcomeOf,
} from "@/test/next-mocks";

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/navigation", () => ({ redirect: fakeRedirect }));
// React's request-level cache only exists while a page renders.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

const { requireUser, SESSION_EXPIRED_PATH } = await import("./dal");

const apiUser = {
  id: "11111111-1111-1111-1111-111111111111",
  first_name: "Asha",
  last_name: "Gurung",
  email: "asha@example.com",
  created_at: "2030-01-01T00:00:00Z",
};

beforeEach(() => cookieStore.jar.clear());
afterEach(() => vi.unstubAllGlobals());

describe("requireUser", () => {
  it("sends visitors with no access token to log in, without asking the backend", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(requireUser);

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(0);
  });

  it("asks the backend who it is, as the logged-in visitor", async () => {
    const token = validFor(600);
    cookieStore.set("sb_access", token);
    const calls = fakeBackend({ "GET /auth/me": { body: apiUser } });

    await outcomeOf(requireUser);

    expect(calls).toHaveLength(1);
    expect(calls[0].authorization).toBe(`Bearer ${token}`);
  });

  it("returns only the fields pages need", async () => {
    cookieStore.set("sb_access", validFor(600));
    fakeBackend({ "GET /auth/me": { body: apiUser } });

    const outcome = await outcomeOf(requireUser);

    expect(outcome.returned).toEqual({
      id: apiUser.id,
      firstName: "Asha",
      lastName: "Gurung",
      email: "asha@example.com",
    });
  });

  it("hands a refused token to the route that can clear it, not to the login page", async () => {
    // Redirecting straight to /login would bounce: the proxy sees the cookie
    // and sends them back here.
    cookieStore.set("sb_access", validFor(600));
    fakeBackend({
      "GET /auth/me": { status: 401, body: { detail: "Invalid token" } },
    });

    const outcome = await outcomeOf(requireUser);

    expect(outcome.redirectedTo).toBe(SESSION_EXPIRED_PATH);
    expect(SESSION_EXPIRED_PATH).toBe("/session-expired");
  });

  it.each([[500], [503], [429]])(
    "does not log anyone out because the backend answered %i",
    async (status) => {
      cookieStore.set("sb_access", validFor(600));
      fakeBackend({ "GET /auth/me": { status, body: {} } });

      await expect(requireUser()).rejects.toMatchObject({ status });
    },
  );

  it("does not log anyone out because the backend is unreachable", async () => {
    cookieStore.set("sb_access", validFor(600));
    fakeBackend({ "GET /auth/me": new TypeError("fetch failed") });

    await expect(requireUser()).rejects.toMatchObject({ status: 0 });
  });
});
