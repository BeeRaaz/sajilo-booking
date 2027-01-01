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
  createBusinessAction,
  updateBusinessAction,
  deleteBusinessAction,
  createServiceAction,
  updateServiceAction,
  deleteServiceAction,
} = await import("./actions");

const TOKEN = validFor(600);
const BIZ = "11111111-1111-4111-8111-111111111111";
const SVC = "22222222-2222-4222-8222-222222222222";

const goodBusiness = { name: "Asha's Salon", timezone: "Asia/Kathmandu" };
const goodService = {
  name: "Haircut",
  description: "",
  duration: "30",
  price: "10.50",
};
const goodServiceEdit = { ...goodService, is_active: true };

beforeEach(() => {
  cookieStore.jar.clear();
  cookieStore.set("sb_access", TOKEN);
  revalidatePath.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

// Every action must refuse the same things in the same way, so those checks
// run once per action.
const session: Array<[string, (businessId?: string) => Promise<unknown>]> = [
  ["createBusinessAction", () => createBusinessAction(goodBusiness)],
  ["updateBusinessAction", () => updateBusinessAction(BIZ, goodBusiness)],
  ["deleteBusinessAction", () => deleteBusinessAction(BIZ)],
  ["createServiceAction", () => createServiceAction(BIZ, goodService)],
  ["updateServiceAction", () => updateServiceAction(BIZ, SVC, goodServiceEdit)],
  ["deleteServiceAction", () => deleteServiceAction(BIZ, SVC)],
];

describe.each(session)("%s", (_name, run) => {
  it("sends visitors who are not logged in to the login page, calling nothing", async () => {
    cookieStore.jar.clear();
    const calls = fakeBackend({});

    const outcome = await outcomeOf(run);

    expect(outcome.redirectedTo).toBe("/login");
    expect(calls).toHaveLength(0);
  });

  it("clears a session the API no longer accepts, rather than showing an error", async () => {
    fakeBackend({
      "POST /businesses": { status: 401, body: { detail: "Invalid token" } },
      [`PATCH /businesses/${BIZ}`]: {
        status: 401,
        body: { detail: "Invalid token" },
      },
      [`DELETE /businesses/${BIZ}`]: {
        status: 401,
        body: { detail: "Invalid token" },
      },
      [`POST /businesses/${BIZ}/services`]: {
        status: 401,
        body: { detail: "Invalid token" },
      },
      [`PATCH /businesses/${BIZ}/services/${SVC}`]: {
        status: 401,
        body: { detail: "Invalid token" },
      },
      [`DELETE /businesses/${BIZ}/services/${SVC}`]: {
        status: 401,
        body: { detail: "Invalid token" },
      },
    });

    const outcome = await outcomeOf(run);

    expect(outcome.redirectedTo).toBe("/session-expired");
  });

  it("explains an unreachable backend in words", async () => {
    fakeBackend({
      "POST /businesses": new TypeError("fetch failed"),
      [`PATCH /businesses/${BIZ}`]: new TypeError("fetch failed"),
      [`DELETE /businesses/${BIZ}`]: new TypeError("fetch failed"),
      [`POST /businesses/${BIZ}/services`]: new TypeError("fetch failed"),
      [`PATCH /businesses/${BIZ}/services/${SVC}`]: new TypeError(
        "fetch failed",
      ),
      [`DELETE /businesses/${BIZ}/services/${SVC}`]: new TypeError(
        "fetch failed",
      ),
    });

    const outcome = await outcomeOf(run);

    expect(outcome.returned).toMatchObject({ ok: false });
    expect((outcome.returned as { message: string }).message).toContain(
      "Could not reach the server",
    );
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("createBusinessAction", () => {
  it("creates the business as the visitor and opens it", async () => {
    const calls = fakeBackend({
      "POST /businesses": { status: 201, body: { id: BIZ } },
    });

    const outcome = await outcomeOf(() => createBusinessAction(goodBusiness));

    expect(outcome.redirectedTo).toBe(`/dashboard/businesses/${BIZ}`);
    expect(calls).toHaveLength(1);
    expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
    expect(calls[0].body).toEqual(goodBusiness);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it("sends trimmed values and nothing it was not asked to", async () => {
    const calls = fakeBackend({
      "POST /businesses": { status: 201, body: { id: BIZ } },
    });

    await outcomeOf(() =>
      createBusinessAction({
        name: "  Salon  ",
        timezone: " UTC ",
        slug: "hijack",
        owner_id: "x",
      }),
    );

    expect(calls[0].body).toEqual({ name: "Salon", timezone: "UTC" });
  });

  it("checks the input itself, without asking the API", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      createBusinessAction({ name: "", timezone: "Mars/Olympus" }),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: {
        name: "Business name is required",
        timezone: "Unknown time zone. Use a name like Asia/Kathmandu",
      },
    });
    expect(calls).toHaveLength(0);
  });

  it.each([[undefined], [null], ["text"], [42], [{}]])(
    "refuses %j as input",
    async (values) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() => createBusinessAction(values));

      expect(outcome.returned).toMatchObject({ ok: false });
      expect(calls).toHaveLength(0);
    },
  );

  it("shows the API's own complaint under the right field", async () => {
    fakeBackend({
      "POST /businesses": {
        status: 422,
        body: {
          detail: [
            { loc: ["body", "timezone"], msg: "Unknown time zone", type: "x" },
          ],
        },
      },
    });

    const outcome = await outcomeOf(() => createBusinessAction(goodBusiness));

    expect(outcome.returned).toEqual({
      ok: false,
      fieldErrors: { timezone: "Unknown time zone" },
    });
  });

  it("says when to try again after a rate limit", async () => {
    fakeBackend({
      "POST /businesses": {
        status: 429,
        body: { detail: "x" },
        headers: { "Retry-After": "30" },
      },
    });

    const outcome = await outcomeOf(() => createBusinessAction(goodBusiness));

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Too many attempts. Please try again in 30 seconds.",
    });
  });

  it("does not refresh the dashboard when nothing was created", async () => {
    fakeBackend({ "POST /businesses": { status: 500, body: {} } });

    await outcomeOf(() => createBusinessAction(goodBusiness));

    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("updateBusinessAction", () => {
  it("patches the named business and reports success", async () => {
    const calls = fakeBackend({
      [`PATCH /businesses/${BIZ}`]: { body: { id: BIZ } },
    });

    const outcome = await outcomeOf(() =>
      updateBusinessAction(BIZ, goodBusiness),
    );

    expect(outcome.returned).toEqual({ ok: true });
    expect(calls[0].body).toEqual(goodBusiness);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it.each([["not-an-id"], [""], ["../../admin"], [`${BIZ}/services`], ["1"]])(
    "refuses the id %j without calling the API",
    async (id) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() =>
        updateBusinessAction(id, goodBusiness),
      );

      expect(outcome.returned).toEqual({
        ok: false,
        message: "We could not find that.",
      });
      expect(calls).toHaveLength(0);
    },
  );

  it("checks the input itself", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      updateBusinessAction(BIZ, { name: " ", timezone: "UTC" }),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: { name: "Business name is required" },
    });
    expect(calls).toHaveLength(0);
  });

  it("shows a business that is not the visitor's as not found", async () => {
    fakeBackend({
      [`PATCH /businesses/${BIZ}`]: {
        status: 404,
        body: { detail: "Business not found" },
      },
    });

    const outcome = await outcomeOf(() =>
      updateBusinessAction(BIZ, goodBusiness),
    );

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Business not found",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteBusinessAction", () => {
  it("deletes it, refreshes the dashboard and goes back to the list", async () => {
    const calls = fakeBackend({
      [`DELETE /businesses/${BIZ}`]: { status: 204 },
    });

    const outcome = await outcomeOf(() => deleteBusinessAction(BIZ));

    expect(outcome.redirectedTo).toBe("/dashboard");
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `DELETE /businesses/${BIZ}`,
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it.each([["not-an-id"], [""], ["../x"]])(
    "refuses the id %j without calling the API",
    async (id) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() => deleteBusinessAction(id));

      expect(outcome.returned).toEqual({
        ok: false,
        message: "We could not find that.",
      });
      expect(calls).toHaveLength(0);
    },
  );

  it("stays put and says why when the API refuses", async () => {
    fakeBackend({
      [`DELETE /businesses/${BIZ}`]: {
        status: 404,
        body: { detail: "Business not found" },
      },
    });

    const outcome = await outcomeOf(() => deleteBusinessAction(BIZ));

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Business not found",
    });
    expect(outcome.redirectedTo).toBeUndefined();
  });
});

describe("createServiceAction", () => {
  const path = `/businesses/${BIZ}/services`;

  it("sends the length as a number and the price as exact text", async () => {
    const calls = fakeBackend({
      [`POST ${path}`]: { status: 201, body: { id: SVC } },
    });

    const outcome = await outcomeOf(() =>
      createServiceAction(BIZ, goodService),
    );

    expect(outcome.redirectedTo).toBe(`/dashboard/businesses/${BIZ}/services`);
    expect(calls[0].body).toEqual({
      name: "Haircut",
      duration: 30,
      price: "10.50",
    });
    expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it("leaves the description out when it is empty", async () => {
    const calls = fakeBackend({ [`POST ${path}`]: { status: 201, body: {} } });

    await outcomeOf(() =>
      createServiceAction(BIZ, { ...goodService, description: "   " }),
    );

    expect(calls[0].body).not.toHaveProperty("description");
  });

  it("sends the description when there is one", async () => {
    const calls = fakeBackend({ [`POST ${path}`]: { status: 201, body: {} } });

    await outcomeOf(() =>
      createServiceAction(BIZ, {
        ...goodService,
        description: " Wash and cut ",
      }),
    );

    expect(calls[0].body).toMatchObject({ description: "Wash and cut" });
  });

  it("does not let a new service start hidden or in another business", async () => {
    const calls = fakeBackend({ [`POST ${path}`]: { status: 201, body: {} } });

    await outcomeOf(() =>
      createServiceAction(BIZ, {
        ...goodService,
        is_active: false,
        business_id: "x",
        id: "y",
      }),
    );

    expect(calls[0].body).toEqual({
      name: "Haircut",
      duration: 30,
      price: "10.50",
    });
  });

  it("checks the input itself, without asking the API", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      createServiceAction(BIZ, {
        name: "",
        description: "",
        duration: "abc",
        price: "-1",
      }),
    );

    expect(outcome.returned).toMatchObject({
      ok: false,
      fieldErrors: {
        name: "Service name is required",
        duration: "Enter the length in whole minutes",
        price: "Enter a price like 10 or 10.50",
      },
    });
    expect(calls).toHaveLength(0);
  });

  it.each([["not-an-id"], [""], ["../x"]])(
    "refuses the business id %j",
    async (id) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() =>
        createServiceAction(id, goodService),
      );

      expect(outcome.returned).toEqual({
        ok: false,
        message: "We could not find that.",
      });
      expect(calls).toHaveLength(0);
    },
  );

  it("shows the API's complaint under the right field", async () => {
    fakeBackend({
      [`POST ${path}`]: {
        status: 422,
        body: {
          detail: [
            { loc: ["body", "price"], msg: "too many digits", type: "x" },
          ],
        },
      },
    });

    const outcome = await outcomeOf(() =>
      createServiceAction(BIZ, goodService),
    );

    expect(outcome.returned).toEqual({
      ok: false,
      fieldErrors: { price: "too many digits" },
    });
  });

  it("shows a business that is not the visitor's as not found", async () => {
    fakeBackend({
      [`POST ${path}`]: { status: 404, body: { detail: "Business not found" } },
    });

    const outcome = await outcomeOf(() =>
      createServiceAction(BIZ, goodService),
    );

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Business not found",
    });
  });
});

describe("updateServiceAction", () => {
  const path = `/businesses/${BIZ}/services/${SVC}`;

  it("saves every field, including whether it is offered", async () => {
    const calls = fakeBackend({ [`PATCH ${path}`]: { body: { id: SVC } } });

    const outcome = await outcomeOf(() =>
      updateServiceAction(BIZ, SVC, {
        ...goodServiceEdit,
        description: "Wash and cut",
        is_active: false,
      }),
    );

    expect(outcome.returned).toEqual({ ok: true });
    expect(calls[0].body).toEqual({
      name: "Haircut",
      description: "Wash and cut",
      duration: 30,
      price: "10.50",
      is_active: false,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it("clears the description when it was emptied", async () => {
    const calls = fakeBackend({ [`PATCH ${path}`]: { body: {} } });

    await outcomeOf(() =>
      updateServiceAction(BIZ, SVC, { ...goodServiceEdit, description: "  " }),
    );

    expect(calls[0].body).toHaveProperty("description", null);
  });

  it.each([
    ["a bad business id", "nope", SVC],
    ["a bad service id", BIZ, "nope"],
    ["both ids bad", "", ""],
  ])(
    "refuses %s without calling the API",
    async (_name, businessId, serviceId) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() =>
        updateServiceAction(businessId, serviceId, goodServiceEdit),
      );

      expect(outcome.returned).toEqual({
        ok: false,
        message: "We could not find that.",
      });
      expect(calls).toHaveLength(0);
    },
  );

  it("insists on a real yes or no for the offered switch", async () => {
    const calls = fakeBackend({});

    const outcome = await outcomeOf(() =>
      updateServiceAction(BIZ, SVC, { ...goodServiceEdit, is_active: "yes" }),
    );

    expect(outcome.returned).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });

  it("shows a service that is not the visitor's as not found", async () => {
    fakeBackend({
      [`PATCH ${path}`]: { status: 404, body: { detail: "Service not found" } },
    });

    const outcome = await outcomeOf(() =>
      updateServiceAction(BIZ, SVC, goodServiceEdit),
    );

    expect(outcome.returned).toEqual({
      ok: false,
      message: "Service not found",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteServiceAction", () => {
  const path = `/businesses/${BIZ}/services/${SVC}`;

  it("deletes it and goes back to the list", async () => {
    const calls = fakeBackend({ [`DELETE ${path}`]: { status: 204 } });

    const outcome = await outcomeOf(() => deleteServiceAction(BIZ, SVC));

    expect(outcome.redirectedTo).toBe(`/dashboard/businesses/${BIZ}/services`);
    expect(calls).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it("explains why a service with bookings stays, and stays on the page", async () => {
    const detail =
      "This service has bookings and cannot be deleted. Set is_active to false to hide it instead.";
    fakeBackend({ [`DELETE ${path}`]: { status: 409, body: { detail } } });

    const outcome = await outcomeOf(() => deleteServiceAction(BIZ, SVC));

    expect(outcome.returned).toEqual({ ok: false, message: detail });
    expect(outcome.redirectedTo).toBeUndefined();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["a bad business id", "nope", SVC],
    ["a bad service id", BIZ, "nope"],
  ])(
    "refuses %s without calling the API",
    async (_name, businessId, serviceId) => {
      const calls = fakeBackend({});

      const outcome = await outcomeOf(() =>
        deleteServiceAction(businessId, serviceId),
      );

      expect(outcome.returned).toEqual({
        ok: false,
        message: "We could not find that.",
      });
      expect(calls).toHaveLength(0);
    },
  );
});
