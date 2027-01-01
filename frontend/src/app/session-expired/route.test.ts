import { beforeEach, describe, expect, it, vi } from "vitest";

import { cookieStore } from "@/test/next-mocks";

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

const { GET } = await import("./route");

beforeEach(() => {
  cookieStore.jar.clear();
  cookieStore.set("sb_access", "a");
  cookieStore.set("sb_refresh", "r");
});

describe("GET /session-expired", () => {
  it("forgets both tokens and shows the login page", async () => {
    const response = await GET(
      new Request("http://localhost:3000/session-expired"),
    );

    expect(cookieStore.jar.size).toBe(0);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  });

  it("is never cached, because it has to clear cookies every time", async () => {
    const routeModule = await import("./route");

    expect(routeModule.dynamic).toBe("force-dynamic");
  });
});
