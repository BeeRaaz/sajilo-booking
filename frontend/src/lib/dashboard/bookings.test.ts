import { describe, expect, it } from "vitest";

import {
  BOOKING_STATUSES,
  bookingsHref,
  nextStatuses,
  parseBookingsQuery,
  statusLabel,
} from "./bookings";

describe("nextStatuses", () => {
  it.each([
    ["pending", ["confirmed", "cancelled"]],
    ["confirmed", ["completed", "cancelled"]],
    ["completed", []],
    ["cancelled", []],
  ] as const)("a %s booking can become %j", (status, expected) => {
    expect(nextStatuses(status)).toEqual(expected);
  });

  it("never offers a booking its own status", () => {
    for (const status of BOOKING_STATUSES) {
      expect(nextStatuses(status)).not.toContain(status);
    }
  });

  it("never offers a way back to pending", () => {
    for (const status of BOOKING_STATUSES) {
      expect(nextStatuses(status)).not.toContain("pending");
    }
  });
});

describe("statusLabel", () => {
  it("has words for every status", () => {
    expect(BOOKING_STATUSES.map(statusLabel)).toEqual([
      "Pending",
      "Confirmed",
      "Completed",
      "Cancelled",
    ]);
  });
});

describe("parseBookingsQuery", () => {
  it("shows every status on the first page when nothing is asked", () => {
    expect(parseBookingsQuery({})).toEqual({ status: undefined, page: 1 });
  });

  it.each(BOOKING_STATUSES)("accepts the %s filter", (status) => {
    expect(parseBookingsQuery({ status }).status).toBe(status);
  });

  it.each([["nope"], [""], ["PENDING"], ["pending "], ["__proto__"]])(
    "ignores the unknown status %j",
    (status) => {
      expect(parseBookingsQuery({ status }).status).toBeUndefined();
    },
  );

  it.each([
    ["2", 2],
    ["17", 17],
    ["001", 1],
    ["0", 1],
    ["-3", 1],
    ["2.5", 1],
    ["abc", 1],
    ["", 1],
    ["1e3", 1],
    ["99999999999", 10_000],
  ])("reads the page %j as %i", (page, expected) => {
    expect(parseBookingsQuery({ page }).page).toBe(expected);
  });

  it("uses the first value when a parameter is repeated", () => {
    expect(
      parseBookingsQuery({
        status: ["confirmed", "pending"],
        page: ["3", "4"],
      }),
    ).toEqual({ status: "confirmed", page: 3 });
  });
});

describe("bookingsHref", () => {
  const base = "/dashboard/businesses/b1/bookings";

  it("leaves out what is only the default", () => {
    expect(bookingsHref(base, { page: 1 })).toBe(base);
  });

  it("carries the status and the page", () => {
    expect(bookingsHref(base, { status: "pending", page: 1 })).toBe(
      `${base}?status=pending`,
    );
    expect(bookingsHref(base, { page: 3 })).toBe(`${base}?page=3`);
    expect(bookingsHref(base, { status: "cancelled", page: 2 })).toBe(
      `${base}?status=cancelled&page=2`,
    );
  });

  it("produces addresses that parse back to the same query", () => {
    const query = { status: "confirmed", page: 4 } as const;
    const url = new URL(bookingsHref(base, query), "http://x");

    expect(parseBookingsQuery(Object.fromEntries(url.searchParams))).toEqual(
      query,
    );
  });
});
