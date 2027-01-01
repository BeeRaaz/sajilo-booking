import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RefreshResult } from "@/lib/auth/refresh";
import { jwt, validFor } from "@/test/jwt";

const refreshSession = vi.fn<(token: string) => Promise<RefreshResult>>();
vi.mock("@/lib/auth/refresh-session", () => ({
  refreshSession: (token: string) => refreshSession(token),
}));

const { proxy, config } = await import("./proxy");

const ORIGIN = "http://localhost:3000";

function request(path: string, cookies: Record<string, string> = {}) {
  const header = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");

  return new NextRequest(`${ORIGIN}${path}`, {
    headers: header ? { cookie: header } : {},
  });
}

const goodAccess = () => validFor(600);
const goodRefresh = () => validFor(100_000);
const expiredAccess = () => jwt(Math.floor(Date.now() / 1000) - 60);

const newTokens = () => ({
  access_token: validFor(900, { n: "new-access" }),
  refresh_token: validFor(259_200, { n: "new-refresh" }),
});

const isRedirect = (response: Response) => response.status === 307;
const location = (response: Response) =>
  new URL(response.headers.get("location")!);
const passesThrough = (response: Response) =>
  response.headers.get("x-middleware-next") === "1";
/** The Set-Cookie lines of a response, as text. */
const setCookies = (response: Response) => response.headers.getSetCookie();
const findCookie = (response: Response, name: string) =>
  setCookies(response).find((c) => c.startsWith(`${name}=`));

beforeEach(() => {
  refreshSession.mockReset();
});

describe("a protected page", () => {
  it("sends a visitor with no cookies to the login page", async () => {
    const response = await proxy(request("/dashboard"));

    expect(isRedirect(response)).toBe(true);
    expect(location(response).pathname).toBe("/login");
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("remembers where they were going, query included", async () => {
    const response = await proxy(request("/dashboard/bookings?status=pending"));

    expect(location(response).searchParams.get("next")).toBe(
      "/dashboard/bookings?status=pending",
    );
  });

  it("lets a logged-in visitor through without touching the backend", async () => {
    const response = await proxy(
      request("/dashboard", {
        sb_access: goodAccess(),
        sb_refresh: goodRefresh(),
      }),
    );

    expect(passesThrough(response)).toBe(true);
    expect(setCookies(response)).toEqual([]);
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("lets through a visitor whose only valid token is the access token", async () => {
    const response = await proxy(
      request("/dashboard", { sb_access: goodAccess() }),
    );

    expect(passesThrough(response)).toBe(true);
  });

  describe("when the access token ran out", () => {
    it("refreshes, stores the new tokens and lets them through", async () => {
      const tokens = newTokens();
      refreshSession.mockResolvedValue({ ok: true, tokens });
      const refresh = goodRefresh();

      const response = await proxy(
        request("/dashboard", {
          sb_access: expiredAccess(),
          sb_refresh: refresh,
        }),
      );

      expect(refreshSession).toHaveBeenCalledWith(refresh);
      expect(passesThrough(response)).toBe(true);
      expect(findCookie(response, "sb_access")).toContain(tokens.access_token);
      expect(findCookie(response, "sb_refresh")).toContain(
        tokens.refresh_token,
      );
    });

    it("also refreshes when the access cookie is simply gone", async () => {
      refreshSession.mockResolvedValue({ ok: true, tokens: newTokens() });

      const response = await proxy(
        request("/dashboard", { sb_refresh: goodRefresh() }),
      );

      expect(passesThrough(response)).toBe(true);
      expect(refreshSession).toHaveBeenCalledTimes(1);
    });

    it("stores the new cookies so scripts cannot read them", async () => {
      refreshSession.mockResolvedValue({ ok: true, tokens: newTokens() });

      const response = await proxy(
        request("/dashboard", { sb_refresh: goodRefresh() }),
      );

      for (const name of ["sb_access", "sb_refresh"]) {
        const cookie = findCookie(response, name)!;
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/SameSite=lax/i);
        expect(cookie).toMatch(/Path=\//);
        expect(cookie).toMatch(/Max-Age=\d+/);
      }
    });

    it("hands the page the new tokens, because the browser has not got them yet", async () => {
      const tokens = newTokens();
      refreshSession.mockResolvedValue({ ok: true, tokens });

      const response = await proxy(
        request("/dashboard", { sb_refresh: goodRefresh() }),
      );

      const forwarded =
        response.headers.get("x-middleware-request-cookie") ?? "";
      expect(forwarded).toContain(tokens.access_token);
      expect(forwarded).toContain(tokens.refresh_token);
    });

    it("sends them to log in and clears the dead cookies when the backend refuses", async () => {
      refreshSession.mockResolvedValue({ ok: false, reason: "rejected" });

      const response = await proxy(
        request("/dashboard", {
          sb_access: expiredAccess(),
          sb_refresh: goodRefresh(),
        }),
      );

      expect(isRedirect(response)).toBe(true);
      expect(location(response).pathname).toBe("/login");
      // A deleted cookie is sent back empty and already expired.
      expect(findCookie(response, "sb_access")).toMatch(/sb_access=;/);
      expect(findCookie(response, "sb_refresh")).toMatch(/sb_refresh=;/);
    });

    it("does not log anyone out because the backend was unreachable", async () => {
      refreshSession.mockResolvedValue({ ok: false, reason: "unavailable" });

      const response = await proxy(
        request("/dashboard", { sb_refresh: goodRefresh() }),
      );

      expect(isRedirect(response)).toBe(true);
      expect(location(response).pathname).toBe("/login");
      expect(setCookies(response)).toEqual([]);
    });

    it("does not treat tokens it cannot store as a login", async () => {
      refreshSession.mockResolvedValue({
        ok: true,
        tokens: { access_token: "garbage", refresh_token: "garbage" },
      });

      const response = await proxy(
        request("/dashboard", { sb_refresh: goodRefresh() }),
      );

      expect(isRedirect(response)).toBe(true);
      expect(setCookies(response)).toEqual([]);
    });
  });
});

describe.each(["/login", "/signup"])("the %s page", (path) => {
  it("is open to visitors with no session", async () => {
    const response = await proxy(request(path));

    expect(passesThrough(response)).toBe(true);
    expect(setCookies(response)).toEqual([]);
  });

  it("sends a logged-in visitor to the dashboard instead", async () => {
    const response = await proxy(request(path, { sb_access: goodAccess() }));

    expect(isRedirect(response)).toBe(true);
    expect(location(response).pathname).toBe("/dashboard");
  });

  it("refreshes first, then sends them to the dashboard with the new cookies", async () => {
    const tokens = newTokens();
    refreshSession.mockResolvedValue({ ok: true, tokens });

    const response = await proxy(request(path, { sb_refresh: goodRefresh() }));

    expect(location(response).pathname).toBe("/dashboard");
    expect(findCookie(response, "sb_access")).toContain(tokens.access_token);
  });

  it("shows the page and clears the cookies when the session is dead", async () => {
    refreshSession.mockResolvedValue({ ok: false, reason: "rejected" });

    const response = await proxy(request(path, { sb_refresh: goodRefresh() }));

    expect(passesThrough(response)).toBe(true);
    expect(findCookie(response, "sb_refresh")).toMatch(/sb_refresh=;/);
  });

  it("shows the page, keeping the cookies, when the backend is unreachable", async () => {
    refreshSession.mockResolvedValue({ ok: false, reason: "unavailable" });

    const response = await proxy(request(path, { sb_refresh: goodRefresh() }));

    expect(passesThrough(response)).toBe(true);
    expect(setCookies(response)).toEqual([]);
  });
});

describe("where it runs", () => {
  it("covers the dashboard and the two login pages, and nothing else", () => {
    expect(config.matcher).toEqual(["/dashboard/:path*", "/login", "/signup"]);
  });
});
