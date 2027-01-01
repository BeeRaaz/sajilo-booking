import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeBackend } from "@/test/next-mocks";

import { createBooking, loadSlots } from "./api";

afterEach(() => vi.unstubAllGlobals());

const SVC = "22222222-2222-4222-8222-222222222222";
const slotsRoute = "GET /public/businesses/salon/slots";
const bookRoute = "POST /public/businesses/salon/bookings";

const client = {
  first_name: "Sita",
  last_name: "Rai",
  email: "sita@example.com",
  phone: "+977 9801234567",
};

describe("loadSlots", () => {
  it("asks for that service on that day, with no login", async () => {
    const calls = fakeBackend({ [slotsRoute]: { body: { slots: [] } } });

    await loadSlots("salon", SVC, "2027-01-11");

    expect(calls).toHaveLength(1);
    expect(calls[0].authorization).toBeNull();
    const query = new URLSearchParams(calls[0].search);
    expect(query.get("service_id")).toBe(SVC);
    expect(query.get("date")).toBe("2027-01-11");
  });

  it("returns the free times", async () => {
    const slots = [
      { starts_at: "2027-01-11T03:15:00Z", ends_at: "2027-01-11T03:45:00Z" },
    ];
    fakeBackend({ [slotsRoute]: { body: { slots } } });

    expect(await loadSlots("salon", SVC, "2027-01-11")).toEqual({
      ok: true,
      slots,
    });
  });

  it("returns an empty list for a closed day", async () => {
    fakeBackend({ [slotsRoute]: { body: { slots: [] } } });

    expect(await loadSlots("salon", SVC, "2027-01-11")).toEqual({
      ok: true,
      slots: [],
    });
  });

  it.each([
    [
      429,
      { "retry-after": "60" },
      "Too many attempts. Please try again in 1 minute.",
    ],
    [429, {}, "Too many attempts. Please try again later."],
    [404, {}, "This business or service is no longer available."],
  ])("says what to do about a %i", async (status, headers, message) => {
    fakeBackend({ [slotsRoute]: { status, body: { detail: "x" }, headers } });

    expect(await loadSlots("salon", SVC, "2027-01-11")).toEqual({
      ok: false,
      message,
    });
  });

  it("passes on the API's own words for a date it refuses", async () => {
    fakeBackend({
      [slotsRoute]: {
        status: 422,
        body: { detail: "That date is in the past" },
      },
    });

    expect(await loadSlots("salon", SVC, "2020-01-01")).toEqual({
      ok: false,
      message: "That date is in the past",
    });
  });

  it("explains an unreachable server", async () => {
    fakeBackend({ [slotsRoute]: new TypeError("fetch failed") });

    const result = await loadSlots("salon", SVC, "2027-01-11");

    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain(
      "Could not reach the server",
    );
  });
});

describe("createBooking", () => {
  const made = { id: "b1", status: "pending" };

  it("sends the booking under the API's field names, and only those", async () => {
    const calls = fakeBackend({ [bookRoute]: { status: 201, body: made } });

    await createBooking("salon", SVC, "2027-01-11T03:15:00Z", client);

    expect(calls[0].authorization).toBeNull();
    expect(calls[0].body).toEqual({
      service_id: SVC,
      starts_at: "2027-01-11T03:15:00Z",
      client_first_name: "Sita",
      client_last_name: "Rai",
      client_email: "sita@example.com",
      client_phone: "+977 9801234567",
    });
  });

  it("returns the booking that was made", async () => {
    fakeBackend({ [bookRoute]: { status: 201, body: made } });

    expect(
      await createBooking("salon", SVC, "2027-01-11T03:15:00Z", client),
    ).toEqual({ ok: true, booking: made });
  });

  it("recognises a time someone else took first", async () => {
    const detail = "That time is no longer available. Please pick another.";
    fakeBackend({ [bookRoute]: { status: 409, body: { detail } } });

    expect(
      await createBooking("salon", SVC, "2027-01-11T03:15:00Z", client),
    ).toEqual({ ok: false, reason: "taken", message: detail });
  });

  it("puts the API's complaints under the form's own field names", async () => {
    fakeBackend({
      [bookRoute]: {
        status: 422,
        body: {
          detail: [
            { loc: ["body", "client_email"], msg: "Bad email", type: "x" },
            { loc: ["body", "client_phone"], msg: "Bad phone", type: "x" },
          ],
        },
      },
    });

    expect(
      await createBooking("salon", SVC, "2027-01-11T03:15:00Z", client),
    ).toEqual({
      ok: false,
      reason: "invalid",
      message: "Please check your details.",
      fieldErrors: { email: "Bad email", phone: "Bad phone" },
    });
  });

  it("shows a refused time as a message, not a field", async () => {
    const detail =
      "That is not a bookable time. Pick one from the business's available slots.";
    fakeBackend({ [bookRoute]: { status: 422, body: { detail } } });

    expect(
      await createBooking("salon", SVC, "2027-01-11T03:15:00Z", client),
    ).toEqual({ ok: false, reason: "other", message: detail });
  });

  it.each([
    [
      429,
      { "retry-after": "600" },
      "Too many attempts. Please try again in 10 minutes.",
    ],
    [429, {}, "Too many attempts. Please try again later."],
    [404, {}, "This business or service is no longer available."],
  ])("says what to do about a %i", async (status, headers, message) => {
    fakeBackend({ [bookRoute]: { status, body: { detail: "x" }, headers } });

    expect(
      await createBooking("salon", SVC, "2027-01-11T03:15:00Z", client),
    ).toEqual({ ok: false, reason: "other", message });
  });

  it("explains an unreachable server, not as a taken time", async () => {
    fakeBackend({ [bookRoute]: new TypeError("fetch failed") });

    const result = await createBooking(
      "salon",
      SVC,
      "2027-01-11T03:15:00Z",
      client,
    );

    expect(result).toMatchObject({ ok: false, reason: "other" });
    expect(!result.ok && result.message).toContain(
      "Could not reach the server",
    );
  });
});

describe("a response the API should never send", () => {
  // Not the API saying no, and not the network failing: something unexpected.
  // It must read as a plain failure, never as "that time was taken".
  const garbled = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("<html>oops</html>", {
            status: 201,
            headers: { "content-type": "application/json" },
          }),
      ),
    );

  it("is a plain failure when booking", async () => {
    garbled();

    expect(
      await createBooking("salon", SVC, "2027-01-11T03:15:00Z", client),
    ).toEqual({
      ok: false,
      reason: "other",
      message: "Something went wrong. Please try again.",
    });
  });

  it("is a plain failure when loading times", async () => {
    garbled();

    expect(await loadSlots("salon", SVC, "2027-01-11")).toEqual({
      ok: false,
      message: "Something went wrong. Please try again.",
    });
  });
});
