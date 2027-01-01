import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validFor } from "@/test/jwt";
import {
  cookieStore,
  fakeBackend,
  fakeNotFound,
  fakeRedirect,
  outcomeOf,
} from "@/test/next-mocks";

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/navigation", () => ({
  redirect: fakeRedirect,
  notFound: fakeNotFound,
}));

const { authedApi, readAsUser, attemptAsUser } = await import("./authed");
const { unwrap } = await import("@/lib/api/client");

const TOKEN = validFor(600);

beforeEach(() => {
  cookieStore.jar.clear();
  cookieStore.set("sb_access", TOKEN);
});
afterEach(() => vi.unstubAllGlobals());

const getMe = (api: Awaited<ReturnType<typeof authedApi>>) =>
  unwrap(api.GET("/auth/me"));

describe("authedApi", () => {
  it("acts as the logged-in visitor", async () => {
    const calls = fakeBackend({ "GET /auth/me": { body: { id: "1" } } });

    await getMe(await authedApi());

    expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("sends visitors with no access token to log in, before any call", async () => {
    cookieStore.jar.clear();
    const calls = fakeBackend({});

    const outcome = await outcomeOf(authedApi);

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(0);
  });
});

describe("readAsUser", () => {
  it("returns what the call returned", async () => {
    fakeBackend({ "GET /auth/me": { body: { id: "42" } } });

    const outcome = await outcomeOf(() => readAsUser(getMe));

    expect(outcome.returned).toEqual({ id: "42" });
  });

  it("hands a refused login to the route that clears the session", async () => {
    fakeBackend({
      "GET /auth/me": { status: 401, body: { detail: "Invalid token" } },
    });

    const outcome = await outcomeOf(() => readAsUser(getMe));

    expect(outcome.redirectedTo).toBe("/session-expired");
  });

  it.each([[404], [422]])(
    "shows the not-found page for a %i",
    async (status) => {
      fakeBackend({ "GET /auth/me": { status, body: {} } });

      const outcome = await outcomeOf(() => readAsUser(getMe));

      expect(outcome.notFound).toBe(true);
    },
  );

  it.each([[500], [503], [429], [403]])(
    "lets a %i through as a real failure, for the error page",
    async (status) => {
      fakeBackend({ "GET /auth/me": { status, body: {} } });

      await expect(readAsUser(getMe)).rejects.toMatchObject({ status });
    },
  );

  it("treats an unreachable backend as a real failure", async () => {
    fakeBackend({ "GET /auth/me": new TypeError("fetch failed") });

    await expect(readAsUser(getMe)).rejects.toMatchObject({ status: 0 });
  });

  it("does not disguise bugs in the caller's own code", async () => {
    fakeBackend({});

    await expect(
      readAsUser(async () => {
        throw new RangeError("a bug");
      }),
    ).rejects.toBeInstanceOf(RangeError);
  });
});

describe("attemptAsUser", () => {
  it("returns the data of a successful call", async () => {
    fakeBackend({ "GET /auth/me": { body: { id: "42" } } });

    const outcome = await outcomeOf(() => attemptAsUser(getMe));

    expect(outcome.returned).toEqual({ ok: true, data: { id: "42" } });
  });

  it("reports a refusal for the form instead of throwing", async () => {
    fakeBackend({
      "GET /auth/me": { status: 409, body: { detail: "Already exists" } },
    });

    const outcome = await outcomeOf(() => attemptAsUser(getMe));

    expect(outcome.returned).toEqual({ ok: false, message: "Already exists" });
  });

  it("puts a conflict on the named field", async () => {
    fakeBackend({ "GET /auth/me": { status: 409, body: { detail: "Taken" } } });

    const outcome = await outcomeOf(() =>
      attemptAsUser(getMe, { duplicateField: "name" }),
    );

    expect(outcome.returned).toEqual({
      ok: false,
      fieldErrors: { name: "Taken" },
    });
  });

  it("still redirects for a dead session, never showing it as a form message", async () => {
    fakeBackend({
      "GET /auth/me": { status: 401, body: { detail: "Invalid token" } },
    });

    const outcome = await outcomeOf(() => attemptAsUser(getMe));

    expect(outcome.redirectedTo).toBe("/session-expired");
    expect(outcome.returned).toBeUndefined();
  });

  it("explains an unreachable backend in words", async () => {
    fakeBackend({ "GET /auth/me": new TypeError("fetch failed") });

    const outcome = await outcomeOf(() => attemptAsUser(getMe));

    expect(outcome.returned).toMatchObject({ ok: false });
    expect((outcome.returned as { message: string }).message).toContain(
      "Could not reach the server",
    );
  });

  it("sends visitors with no access token to log in, before any call", async () => {
    cookieStore.jar.clear();
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() => attemptAsUser(getMe));

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(0);
  });

  it("never swallows a redirect raised inside the call", async () => {
    fakeBackend({});

    const outcome = await outcomeOf(() =>
      attemptAsUser(async () => fakeRedirect("/elsewhere")),
    );

    expect(outcome.redirectedTo).toBe("/elsewhere");
    expect(outcome.returned).toBeUndefined();
  });

  it("never swallows a not-found raised inside the call", async () => {
    fakeBackend({});

    const outcome = await outcomeOf(() =>
      attemptAsUser(async () => fakeNotFound()),
    );

    expect(outcome.notFound).toBe(true);
  });

  it("does not turn a bug into a friendly form message", async () => {
    fakeBackend({});

    await expect(
      attemptAsUser(async () => {
        throw new RangeError("a bug");
      }),
    ).rejects.toBeInstanceOf(RangeError);
  });
});
