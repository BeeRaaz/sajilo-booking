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
// React's request-level cache only exists while a page renders.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

const {
  listBusinesses,
  getBusiness,
  listServices,
  getService,
  listAvailability,
  listBookings,
} = await import("./data");

const TOKEN = validFor(600);
const BIZ = "11111111-1111-4111-8111-111111111111";
const SVC = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  cookieStore.jar.clear();
  cookieStore.set("sb_access", TOKEN);
});
afterEach(() => vi.unstubAllGlobals());

const cases: Array<[string, string, () => Promise<unknown>]> = [
  ["listBusinesses", "GET /businesses", () => listBusinesses()],
  ["getBusiness", `GET /businesses/${BIZ}`, () => getBusiness(BIZ)],
  ["listServices", `GET /businesses/${BIZ}/services`, () => listServices(BIZ)],
  [
    "getService",
    `GET /businesses/${BIZ}/services/${SVC}`,
    () => getService(BIZ, SVC),
  ],
  [
    "listAvailability",
    `GET /businesses/${BIZ}/availability`,
    () => listAvailability(BIZ),
  ],
  [
    "listBookings",
    `GET /businesses/${BIZ}/bookings`,
    () => listBookings(BIZ, { page: 1 }),
  ],
];

describe.each(cases)("%s", (_name, route, run) => {
  it("asks the API for the right thing, as the visitor", async () => {
    const calls = fakeBackend({ [route]: { body: [] } });

    await run();

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([route]);
    expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("returns what the API said", async () => {
    fakeBackend({ [route]: { body: { marker: "here" } } });

    const outcome = await outcomeOf(run);

    expect(outcome.returned).toEqual({ marker: "here" });
  });

  it("clears a session the API no longer accepts", async () => {
    fakeBackend({
      [route]: { status: 401, body: { detail: "Invalid token" } },
    });

    const outcome = await outcomeOf(run);

    expect(outcome.redirectedTo).toBe("/session-expired");
  });

  it("sends visitors who are not logged in to the login page, calling nothing", async () => {
    cookieStore.jar.clear();
    const calls = fakeBackend({});

    const outcome = await outcomeOf(run);

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(0);
  });

  it("lets a server failure reach the error page", async () => {
    fakeBackend({ [route]: { status: 500, body: {} } });

    await expect(run()).rejects.toMatchObject({ status: 500 });
  });
});

describe("one business or service", () => {
  it.each<[string, () => Promise<unknown>, string]>([
    [
      "getBusiness",
      () => getBusiness("not-an-id"),
      "GET /businesses/not-an-id",
    ],
    [
      "getService",
      () => getService(BIZ, "nope"),
      `GET /businesses/${BIZ}/services/nope`,
    ],
  ])(
    "%s shows the not-found page for an id the API calls invalid (422)",
    async (_n, run, route) => {
      fakeBackend({ [route]: { status: 422, body: { detail: [] } } });

      expect((await outcomeOf(run)).notFound).toBe(true);
    },
  );

  it.each<[string, () => Promise<unknown>, string]>([
    ["getBusiness", () => getBusiness(BIZ), `GET /businesses/${BIZ}`],
    [
      "getService",
      () => getService(BIZ, SVC),
      `GET /businesses/${BIZ}/services/${SVC}`,
    ],
    [
      "listServices",
      () => listServices(BIZ),
      `GET /businesses/${BIZ}/services`,
    ],
  ])(
    "%s shows the not-found page for something that is not the visitor's (404)",
    async (_n, run, route) => {
      fakeBackend({ [route]: { status: 404, body: { detail: "not found" } } });

      expect((await outcomeOf(run)).notFound).toBe(true);
    },
  );
});

describe("listBookings", () => {
  const route = `GET /businesses/${BIZ}/bookings`;

  it("asks for the first page with no filter by default", async () => {
    const calls = fakeBackend({ [route]: { body: { items: [] } } });

    await listBookings(BIZ, { page: 1 });

    const query = new URLSearchParams(calls[0].search);
    expect(query.get("limit")).toBe("20");
    expect(query.get("offset")).toBe("0");
    expect(query.has("status")).toBe(false);
  });

  it("turns a page number into an offset and passes the status filter on", async () => {
    const calls = fakeBackend({ [route]: { body: { items: [] } } });

    await listBookings(BIZ, { page: 3, status: "pending" });

    const query = new URLSearchParams(calls[0].search);
    expect(query.get("offset")).toBe("40");
    expect(query.get("limit")).toBe("20");
    expect(query.get("status")).toBe("pending");
  });
});
