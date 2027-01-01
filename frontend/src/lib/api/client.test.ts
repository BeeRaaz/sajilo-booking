import { describe, expect, it, vi } from "vitest";

import { DEFAULT_TIMEOUT_MS, createApiClient, unwrap } from "./client";
import { ApiError, NETWORK_ERROR_STATUS } from "./errors";

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    ...init,
  });
}

/** A client whose "network" is a function we control. */
function clientWith(
  respond: (request: Request) => Response | Promise<Response>,
  options: { accessToken?: string; headers?: Record<string, string> } = {},
) {
  const seen: Request[] = [];
  const fetch = vi.fn(async (request: Request) => {
    seen.push(request);
    return respond(request);
  });

  return {
    api: createApiClient({ baseUrl: "https://api.test", fetch, ...options }),
    seen,
    fetch,
  };
}

describe("createApiClient", () => {
  it("calls the base URL with the path from the API description", async () => {
    const { api, seen } = clientWith(() => json({ status: "healthy" }));

    await api.GET("/health-check");

    expect(seen[0].url).toBe("https://api.test/health-check");
    expect(seen[0].method).toBe("GET");
  });

  it("sends the access token as a bearer token", async () => {
    const { api, seen } = clientWith(() => json([]), {
      accessToken: "abc.def.ghi",
    });

    await api.GET("/businesses");

    expect(seen[0].headers.get("authorization")).toBe("Bearer abc.def.ghi");
  });

  it("sends no Authorization header without a token", async () => {
    const { api, seen } = clientWith(() => json({}));

    await api.GET("/health-check");

    expect(seen[0].headers.has("authorization")).toBe(false);
  });

  it("adds extra headers to every request", async () => {
    const { api, seen } = clientWith(() => json({}), {
      headers: { "X-Forwarded-For": "1.2.3.4" },
    });

    await api.GET("/health-check");

    expect(seen[0].headers.get("x-forwarded-for")).toBe("1.2.3.4");
  });

  it("sends JSON bodies", async () => {
    const { api, seen } = clientWith(() =>
      json({ access_token: "a", refresh_token: "r", token_type: "bearer" }),
    );

    await api.POST("/auth/login", {
      body: { email: "a@example.com", password: "a-long-enough-password" },
    });

    expect(seen[0].headers.get("content-type")).toContain("application/json");
    expect(await seen[0].json()).toEqual({
      email: "a@example.com",
      password: "a-long-enough-password",
    });
  });

  it("puts path and query parameters where the API expects them", async () => {
    const { api, seen } = clientWith(() => json({ slots: [] }));

    await api.GET("/public/businesses/{slug}/slots", {
      params: {
        path: { slug: "my-shop" },
        query: {
          service_id: "11111111-1111-1111-1111-111111111111",
          date: "2030-01-07",
        },
      },
    });

    const url = new URL(seen[0].url);
    expect(url.pathname).toBe("/public/businesses/my-shop/slots");
    expect(url.searchParams.get("date")).toBe("2030-01-07");
    expect(url.searchParams.get("service_id")).toBe(
      "11111111-1111-1111-1111-111111111111",
    );
  });

  it("never reuses cached answers", async () => {
    const { api, seen } = clientWith(() => json({}));

    await api.GET("/health-check");

    expect(seen[0].cache).toBe("no-store");
  });

  it("gives up on a request that never answers", async () => {
    const api = createApiClient({
      baseUrl: "https://api.test",
      timeoutMs: 50,
      fetch: (request) =>
        new Promise<Response>((_resolve, reject) => {
          request.signal.addEventListener("abort", () =>
            reject(request.signal.reason),
          );
        }),
    });

    const error = await unwrap(api.GET("/health-check")).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(NETWORK_ERROR_STATUS);
  });

  it("waits 10 seconds by default", () => {
    expect(DEFAULT_TIMEOUT_MS).toBe(10_000);
  });
});

describe("unwrap", () => {
  it("returns the data of a successful call", async () => {
    const { api } = clientWith(() =>
      json({ status: "healthy", database: "connected" }),
    );

    const data = await unwrap(api.GET("/health-check"));

    expect(data).toEqual({ status: "healthy", database: "connected" });
  });

  it("returns nothing for a 204 No Content", async () => {
    const { api } = clientWith(() => new Response(null, { status: 204 }));

    await expect(unwrap(api.POST("/auth/logout-all"))).resolves.toBeUndefined();
  });

  it("throws the API's message for a failed call", async () => {
    const { api } = clientWith(() =>
      json({ detail: "Invalid credentials" }, { status: 401 }),
    );

    const error = await unwrap(
      api.POST("/auth/login", {
        body: { email: "a@example.com", password: "a-long-enough-password" },
      }),
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect((error as ApiError).message).toBe("Invalid credentials");
  });

  it("throws field errors for a rejected form", async () => {
    const { api } = clientWith(() =>
      json(
        {
          detail: [{ loc: ["body", "email"], msg: "not an email", type: "x" }],
        },
        { status: 422 },
      ),
    );

    const error = await unwrap(
      api.POST("/auth/signup", {
        body: { first_name: "A", last_name: "B", email: "x", password: "y" },
      }),
    ).catch((e: unknown) => e);

    expect((error as ApiError).fieldErrors).toEqual({ email: "not an email" });
  });

  it("carries the wait time of a 429", async () => {
    const { api } = clientWith(() =>
      json(
        { detail: "Too many requests. Please try again later." },
        { status: 429, headers: { "Retry-After": "42" } },
      ),
    );

    const error = await unwrap(api.GET("/businesses")).catch((e: unknown) => e);

    expect((error as ApiError).status).toBe(429);
    expect((error as ApiError).retryAfter).toBe(42);
  });

  it("survives an error page that is not JSON", async () => {
    const { api } = clientWith(
      () => new Response("<html>Bad gateway</html>", { status: 502 }),
    );

    const error = await unwrap(api.GET("/health-check")).catch(
      (e: unknown) => e,
    );

    expect((error as ApiError).status).toBe(502);
    expect((error as ApiError).message).toBe(
      "Something went wrong on our side. Please try again.",
    );
  });

  it("reports a broken connection as a network error, not a crash", async () => {
    const { api } = clientWith(() => {
      throw new TypeError("fetch failed");
    });

    const error = await unwrap(api.GET("/health-check")).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(NETWORK_ERROR_STATUS);
    expect((error as ApiError).message).not.toContain("fetch failed");
  });
});
