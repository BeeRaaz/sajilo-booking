import { afterEach, describe, expect, it, vi } from "vitest";

import { publicApiUrl, serverApiUrl, trimTrailingSlashes } from "./config";

afterEach(() => vi.unstubAllEnvs());

describe("trimTrailingSlashes", () => {
  it.each([
    ["http://api.test", "http://api.test"],
    ["http://api.test/", "http://api.test"],
    ["http://api.test///", "http://api.test"],
    ["http://api.test/v1/", "http://api.test/v1"],
  ])("%s -> %s", (input, expected) => {
    expect(trimTrailingSlashes(input)).toBe(expected);
  });
});

describe("publicApiUrl", () => {
  it("uses NEXT_PUBLIC_API_URL", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com/");

    expect(publicApiUrl()).toBe("https://api.example.com");
  });

  it.each([[""], ["   "]])(
    "falls back to the local API when it is %j",
    (value) => {
      vi.stubEnv("NEXT_PUBLIC_API_URL", value);

      expect(publicApiUrl()).toBe("http://localhost:8000");
    },
  );

  it("never reads the server-only address", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://public.example.com");
    vi.stubEnv("API_URL", "http://backend:8000");

    expect(publicApiUrl()).toBe("https://public.example.com");
  });
});

describe("serverApiUrl", () => {
  it("prefers the server-only address", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://public.example.com");
    vi.stubEnv("API_URL", "http://backend:8000/");

    expect(serverApiUrl()).toBe("http://backend:8000");
  });

  it("uses the public address when no server address is set", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://public.example.com");
    vi.stubEnv("API_URL", "");

    expect(serverApiUrl()).toBe("https://public.example.com");
  });
});
