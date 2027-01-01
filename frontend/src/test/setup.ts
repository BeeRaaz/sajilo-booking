import { afterEach } from "vitest";

// Component tests run in a browser-like environment (a file opts in with
// `// @vitest-environment jsdom`). Plain logic tests stay in Node and skip this.
if (typeof document !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  await import("@testing-library/jest-dom/vitest");

  // Without this, a component rendered by one test is still on the page in the next.
  afterEach(cleanup);
}
