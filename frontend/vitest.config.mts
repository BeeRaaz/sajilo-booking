import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./src/test/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    // Dates must come out the same on every machine. Los Angeles is behind
    // both UTC and the business zones the tests use, so a function that
    // wrongly uses the local zone gives a different answer from all of them.
    env: { TZ: "America/Los_Angeles" },
  },
});
