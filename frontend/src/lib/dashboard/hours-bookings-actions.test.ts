import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validFor } from "@/test/jwt";
import {
  cookieStore,
  fakeBackend,
  fakeNotFound,
  fakeRedirect,
  outcomeOf,
} from "@/test/next-mocks";

const revalidatePath = vi.fn();

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/navigation", () => ({
  redirect: fakeRedirect,
  notFound: fakeNotFound,
}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));

const {
  createAvailabilityAction,
  deleteAvailabilityAction,
  changeBookingStatusAction,
} = await import("./actions");

const TOKEN = validFor(600);
const BIZ = "11111111-1111-4111-8111-111111111111";
const WIN = "33333333-3333-4333-8333-333333333333";
const BOOKING = "44444444-4444-4444-8444-444444444444";

const goodWindow = {
  day_of_week: "monday",
  start_time: "09:00",
  end_time: "17:00",
};

const windowsPath = `/businesses/${BIZ}/availability`;
const windowPath = `${windowsPath}/${WIN}`;
const statusPath = `/businesses/${BIZ}/bookings/${BOOKING}/status`;

beforeEach(() => {
  cookieStore.jar.clear();
  cookieStore.set("sb_access", TOKEN);
  revalidatePath.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

const actions: Array<[string, () => Promise<unknown>, string]> = [
  [
    "createAvailabilityAction",
    () => createAvailabilityAction(BIZ, goodWindow),
    `POST ${windowsPath}`,
  ],
  [
    "deleteAvailabilityAction",
    () => deleteAvailabilityAction(BIZ, WIN),
    `DELETE ${windowPath}`,
  ],
  [
    "changeBookingStatusAction",
    () => changeBookingStatusAction(BIZ, BOOKING, "confirmed"),
    `PATCH ${statusPath}`,
  ],
];

describe.each(actions)("%s", (_name, run, route) => {
  it("sends visitors who are not logged in to the login page, calling nothing", async () => {
    cookieStore.jar.clear();
    const calls = fakeBackend({});

    const outcome = await outcomeOf(run);

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(0);
  });

  it("clears a session the API no longer accepts", async () => {
    fakeBackend({
      [route]: { status: 401, body: { detail: "Invalid token" } },
    });

    const outcome = await outcomeOf(run);

    expect(outcome.redirectedTo).toBe("/session-expired");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("explains an unreachable backend in words", async () => {
    fakeBackend({ [route]: new TypeError("fetch failed") });

    const outcome = await outcomeOf(run);

    expect((outcome.returned as { message: string }).message).toContain(
      "Could not reach the server",
    );
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("tells the visitor when it is not theirs to change (404)", async () => {
    fakeBackend({ [route]: { status: 404, body: { detail: "Not found" } } });

    const outcome = await outcomeOf(run);

    expect(outcome.returned).toEqual({ ok: false, message: "Not found" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("asks for a fresh dashboard when it worked", async () => {
    fakeBackend({
      [route]: { status: route.startsWith("DELETE") ? 204 : 200 },
    });

    const outcome = await outcomeOf(run);

    expect(outcome.returned).toEqual({ ok: true });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });
});

describe("createAvailabilityAction", () => {
  it("sends the window as the visitor, exactly as typed", async () => {
    const calls = fakeBackend({ [`POST ${windowsPath}`]: { status: 201 } });

    await createAvailabilityAction(BIZ, goodWindow);

    expect(calls).toHaveLength(1);
    expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
    expect(calls[0].body).toEqual(goodWindow);
  });

  it("sends nothing it was not asked to", async () => {
    const calls = fakeBackend({ [`POST ${windowsPath}`]: { status: 201 } });

    await createAvailabilityAction(BIZ, { ...goodWindow, id: "x", extra: 1 });

    expect(calls[0].body).toEqual(goodWindow);
  });

  it("checks the input itself, without asking the API", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      createAvailabilityAction(BIZ, {
        day_of_week: "funday",
        start_time: "9am",
        end_time: "",
      }),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: {
        day_of_week: "Choose a day",
        start_time: "Start time must be a time like 09:30",
        end_time: "End time must be a time like 09:30",
      },
    });
    expect(calls).toHaveLength(0);
  });

  it("refuses a window that ends before it starts", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      createAvailabilityAction(BIZ, {
        ...goodWindow,
        start_time: "17:00",
        end_time: "09:00",
      }),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: { end_time: "End time must be after the start time" },
    });
    expect(calls).toHaveLength(0);
  });

  it.each([[undefined], [null], ["text"], [42], [[]]])(
    "refuses %j as input",
    async (values) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() =>
        createAvailabilityAction(BIZ, values),
      );

      expect(outcome.returned).toMatchObject({ ok: false });
      expect(calls).toHaveLength(0);
    },
  );

  it("refuses a bad business id without calling the API", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      createAvailabilityAction("nope", goodWindow),
    );

    expect(outcome.returned).toEqual({
      ok: false,
      message: "We could not find that.",
    });
    expect(calls).toHaveLength(0);
  });

  it("shows an overlap with an existing window as the API words it", async () => {
    const detail =
      "This window overlaps an existing window on the same day. Delete or change the existing one first.";
    fakeBackend({ [`POST ${windowsPath}`]: { status: 409, body: { detail } } });

    const outcome = await outcomeOf(() =>
      createAvailabilityAction(BIZ, goodWindow),
    );

    expect(outcome.returned).toEqual({ ok: false, message: detail });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("shows the API's own complaint under the right field", async () => {
    fakeBackend({
      [`POST ${windowsPath}`]: {
        status: 422,
        body: {
          detail: [
            { loc: ["body", "end_time"], msg: "end_time is odd", type: "x" },
          ],
        },
      },
    });

    const outcome = await outcomeOf(() =>
      createAvailabilityAction(BIZ, goodWindow),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: { end_time: expect.any(String) },
    });
  });
});

describe("deleteAvailabilityAction", () => {
  it("deletes that window of that business", async () => {
    const calls = fakeBackend({ [`DELETE ${windowPath}`]: { status: 204 } });

    await deleteAvailabilityAction(BIZ, WIN);

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `DELETE ${windowPath}`,
    ]);
    expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
  });

  it.each([
    ["a bad business id", "nope", WIN],
    ["a bad window id", BIZ, "nope"],
  ])("refuses %s without calling the API", async (_n, businessId, windowId) => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      deleteAvailabilityAction(businessId, windowId),
    );

    expect(outcome.returned).toEqual({
      ok: false,
      message: "We could not find that.",
    });
    expect(calls).toHaveLength(0);
  });
});

describe("changeBookingStatusAction", () => {
  it.each(["confirmed", "cancelled", "completed"])(
    "asks the API to make it %s",
    async (status) => {
      const calls = fakeBackend({ [`PATCH ${statusPath}`]: { status: 200 } });

      await changeBookingStatusAction(BIZ, BOOKING, status);

      expect(calls).toHaveLength(1);
      expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
      expect(calls[0].body).toEqual({ status });
    },
  );

  it.each([["done"], [""], [null], [undefined], [1], ["CONFIRMED"]])(
    "refuses %j as a status without calling the API",
    async (status) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() =>
        changeBookingStatusAction(BIZ, BOOKING, status),
      );

      expect(outcome.returned).toEqual({
        ok: false,
        message: "That is not a booking status.",
      });
      expect(calls).toHaveLength(0);
    },
  );

  it.each([
    ["a bad business id", "nope", BOOKING],
    ["a bad booking id", BIZ, "nope"],
  ])(
    "refuses %s without calling the API",
    async (_n, businessId, bookingId) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() =>
        changeBookingStatusAction(businessId, bookingId, "confirmed"),
      );

      expect(outcome.returned).toEqual({
        ok: false,
        message: "We could not find that.",
      });
      expect(calls).toHaveLength(0);
    },
  );

  it("reports a change the API refuses (409) and leaves the page alone", async () => {
    const detail = "A cancelled booking cannot be changed to confirmed";
    fakeBackend({ [`PATCH ${statusPath}`]: { status: 409, body: { detail } } });

    const outcome = await outcomeOf(() =>
      changeBookingStatusAction(BIZ, BOOKING, "confirmed"),
    );

    expect(outcome.returned).toEqual({ ok: false, message: detail });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
