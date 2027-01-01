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

const { loginAction, signupAction, logoutAction } = await import("./actions");

const tokenReply = () => ({
  status: 200,
  body: {
    access_token: validFor(900),
    refresh_token: validFor(259_200),
    token_type: "bearer",
  },
});

const goodLogin = { email: "asha@example.com", password: "whatever-password" };
const goodSignup = {
  first_name: "Asha",
  last_name: "Gurung",
  email: "asha@example.com",
  password: "a-long-enough-password",
};

beforeEach(() => cookieStore.jar.clear());
afterEach(() => vi.unstubAllGlobals());

describe("loginAction", () => {
  it("logs in: stores both tokens in httpOnly cookies and goes to the dashboard", async () => {
    const calls = fakeBackend({ "POST /auth/login": tokenReply() });

    const outcome = await outcomeOf(() => loginAction(goodLogin));

    expect(outcome.redirectedTo).toBe("/dashboard");
    expect([...cookieStore.jar.keys()].sort()).toEqual([
      "sb_access",
      "sb_refresh",
    ]);
    for (const { options } of cookieStore.jar.values()) {
      expect(options).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
    }
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual(goodLogin);
  });

  it("goes back to the page they came from", async () => {
    fakeBackend({ "POST /auth/login": tokenReply() });

    const outcome = await outcomeOf(() =>
      loginAction(goodLogin, "/dashboard/bookings?x=1"),
    );

    expect(outcome.redirectedTo).toBe("/dashboard/bookings?x=1");
  });

  it.each([
    ["https://evil.example"],
    ["//evil.example"],
    ["/login"],
    ["javascript:alert(1)"],
  ])("ignores the unsafe destination %s", async (next) => {
    fakeBackend({ "POST /auth/login": tokenReply() });

    const outcome = await outcomeOf(() => loginAction(goodLogin, next));

    expect(outcome.redirectedTo).toBe("/dashboard");
  });

  it("reports wrong credentials and stores nothing", async () => {
    fakeBackend({
      "POST /auth/login": {
        status: 401,
        body: { detail: "Invalid credentials" },
      },
    });

    const outcome = await outcomeOf(() => loginAction(goodLogin));

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Invalid credentials",
    });
    expect(cookieStore.jar.size).toBe(0);
  });

  it("checks the input itself, without asking the backend", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      loginAction({ email: "nope", password: "" }),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: {
        email: "Enter a valid email address",
        password: "Password is required",
      },
    });
    expect(calls).toHaveLength(0);
  });

  it.each([[undefined], [null], ["text"], [42], [{}]])(
    "refuses %j as input",
    async (values) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() => loginAction(values));

      expect(outcome.returned).toMatchObject({ ok: false });
      expect(calls).toHaveLength(0);
    },
  );

  it("sends only the known fields to the backend", async () => {
    const calls = fakeBackend({ "POST /auth/login": tokenReply() });

    await outcomeOf(() => loginAction({ ...goodLogin, role: "admin" }));

    expect(calls[0].body).toEqual(goodLogin);
  });

  it("says when to try again after a rate limit", async () => {
    fakeBackend({
      "POST /auth/login": {
        status: 429,
        body: { detail: "Too many requests." },
        headers: { "Retry-After": "45" },
      },
    });

    const outcome = await outcomeOf(() => loginAction(goodLogin));

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Too many attempts. Please try again in 45 seconds.",
    });
  });

  it("explains an unreachable backend in words", async () => {
    fakeBackend({ "POST /auth/login": new TypeError("fetch failed") });

    const outcome = await outcomeOf(() => loginAction(goodLogin));

    expect(outcome.returned).toMatchObject({ ok: false });
    expect((outcome.returned as { message: string }).message).toContain(
      "Could not reach the server",
    );
    expect(cookieStore.jar.size).toBe(0);
  });

  it("does not start a session from tokens it cannot store", async () => {
    fakeBackend({
      "POST /auth/login": {
        body: { access_token: "garbage", refresh_token: "garbage" },
      },
    });

    const outcome = await outcomeOf(() => loginAction(goodLogin));

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Could not start your session. Please try again.",
    });
    expect(cookieStore.jar.size).toBe(0);
  });
});

describe("signupAction", () => {
  it("creates the account, logs in and goes to the dashboard", async () => {
    const calls = fakeBackend({
      "POST /auth/signup": { status: 201, body: { id: "1" } },
      "POST /auth/login": tokenReply(),
    });

    const outcome = await outcomeOf(() => signupAction(goodSignup));

    expect(outcome.redirectedTo).toBe("/dashboard");
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "POST /auth/signup",
      "POST /auth/login",
    ]);
    expect(calls[0].body).toEqual(goodSignup);
    expect(calls[1].body).toEqual({
      email: goodSignup.email,
      password: goodSignup.password,
    });
    expect([...cookieStore.jar.keys()].sort()).toEqual([
      "sb_access",
      "sb_refresh",
    ]);
  });

  it("sends only the known fields to the backend", async () => {
    const calls = fakeBackend({
      "POST /auth/signup": { status: 201, body: {} },
      "POST /auth/login": tokenReply(),
    });

    await outcomeOf(() => signupAction({ ...goodSignup, is_admin: true }));

    expect(calls[0].body).toEqual(goodSignup);
  });

  it("puts 'email already used' under the email field", async () => {
    fakeBackend({
      "POST /auth/signup": {
        status: 409,
        body: { detail: "User with this email already exists" },
      },
    });

    const outcome = await outcomeOf(() => signupAction(goodSignup));

    expect(outcome.returned).toEqual({
      ok: false,
      fieldErrors: { email: "User with this email already exists" },
    });
    expect(cookieStore.jar.size).toBe(0);
  });

  it("shows the backend's per-field complaints", async () => {
    fakeBackend({
      "POST /auth/signup": {
        status: 422,
        body: {
          detail: [{ loc: ["body", "password"], msg: "too weak", type: "x" }],
        },
      },
    });

    const outcome = await outcomeOf(() => signupAction(goodSignup));

    expect(outcome.returned).toEqual({
      ok: false,
      fieldErrors: { password: "too weak" },
    });
  });

  it("checks the input itself, without asking the backend", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      signupAction({ ...goodSignup, password: "short", first_name: " " }),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: {
        password: "Password must be at least 12 characters",
        first_name: "First name is required",
      },
    });
    expect(calls).toHaveLength(0);
  });

  it("sends them to log in, with a friendly note, if only the automatic login failed", async () => {
    fakeBackend({
      "POST /auth/signup": { status: 201, body: {} },
      "POST /auth/login": {
        status: 429,
        body: { detail: "Too many requests." },
      },
    });

    const outcome = await outcomeOf(() => signupAction(goodSignup));

    expect(outcome.redirectedTo).toBe("/login?created=1");
    expect(cookieStore.jar.size).toBe(0);
  });

  it("does the same when the tokens cannot be stored", async () => {
    fakeBackend({
      "POST /auth/signup": { status: 201, body: {} },
      "POST /auth/login": {
        body: { access_token: "garbage", refresh_token: "garbage" },
      },
    });

    const outcome = await outcomeOf(() => signupAction(goodSignup));

    expect(outcome.redirectedTo).toBe("/login?created=1");
    expect(cookieStore.jar.size).toBe(0);
  });

  it("never tries to log in when the account was not created", async () => {
    const calls = fakeBackend({
      "POST /auth/signup": { status: 409, body: { detail: "exists" } },
    });

    await outcomeOf(() => signupAction(goodSignup));

    expect(calls.map((c) => c.path)).toEqual(["/auth/signup"]);
  });
});

describe("logoutAction", () => {
  function loggedIn() {
    cookieStore.set("sb_access", validFor(600));
    cookieStore.set("sb_refresh", "the-refresh-token");
  }

  it("ends the session on the backend, forgets the cookies and shows login", async () => {
    loggedIn();
    const calls = fakeBackend({ "POST /auth/logout": { status: 204 } });

    const outcome = await outcomeOf(logoutAction);

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ refresh_token: "the-refresh-token" });
    expect(cookieStore.jar.size).toBe(0);
  });

  it("logs out here even when the backend cannot be told", async () => {
    loggedIn();
    fakeBackend({ "POST /auth/logout": new TypeError("fetch failed") });

    const outcome = await outcomeOf(logoutAction);

    expect(outcome.redirectedTo).toBe("/login");
    expect(cookieStore.jar.size).toBe(0);
  });

  it("logs out here even when the backend refuses", async () => {
    loggedIn();
    fakeBackend({ "POST /auth/logout": { status: 500, body: {} } });

    const outcome = await outcomeOf(logoutAction);

    expect(outcome.redirectedTo).toBe("/login");
    expect(cookieStore.jar.size).toBe(0);
  });

  it("does not bother the backend when there is nothing to end", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(logoutAction);

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(0);
  });
});
