import { describe, expect, it } from "vitest";

import {
  availabilitySchema,
  businessSchema,
  serviceEditSchema,
  serviceSchema,
  WEEKDAYS,
} from "./schemas";

/** The message a form would show for each field: the first one reported. */
const errorsOf = (result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => {
  const messages: Record<string, string> = {};
  for (const issue of result.error?.issues ?? []) {
    messages[String(issue.path[0])] ??= issue.message;
  }
  return messages;
};

describe("businessSchema", () => {
  const good = { name: "Asha's Salon", timezone: "Asia/Kathmandu" };

  it("accepts a good form", () => {
    expect(businessSchema.parse(good)).toEqual(good);
  });

  it("trims the name and the time zone", () => {
    const parsed = businessSchema.parse({
      name: "  Salon ",
      timezone: " UTC ",
    });

    expect(parsed).toEqual({ name: "Salon", timezone: "UTC" });
  });

  it.each([
    ["UTC"],
    ["Asia/Kathmandu"],
    ["Europe/London"],
    ["America/New_York"],
  ])("knows the time zone %s", (timezone) => {
    expect(businessSchema.safeParse({ ...good, timezone }).success).toBe(true);
  });

  it.each([
    ["the wrong capitalisation", "asia/kathmandu"],
    ["an offset the API would refuse", "+05:45"],
    ["a city without its region", "Kathmandu"],
    ["a made-up name", "Mars/Olympus"],
    ["a trailing slash", "Asia/Kathmandu/"],
  ])("refuses %s", (_name, timezone) => {
    expect(
      errorsOf(businessSchema.safeParse({ ...good, timezone })).timezone,
    ).toBe("Unknown time zone. Use a name like Asia/Kathmandu");
  });

  it("asks for a time zone rather than guessing one", () => {
    expect(
      errorsOf(businessSchema.safeParse({ ...good, timezone: "  " })).timezone,
    ).toBe("Time zone is required");
  });

  it.each([
    ["", "Business name is required"],
    ["   ", "Business name is required"],
    ["x".repeat(101), "Business name must be at most 100 characters"],
  ])("refuses the name %j", (name, message) => {
    expect(errorsOf(businessSchema.safeParse({ ...good, name })).name).toBe(
      message,
    );
  });

  it("accepts a name of exactly 100 characters", () => {
    expect(
      businessSchema.safeParse({ ...good, name: "x".repeat(100) }).success,
    ).toBe(true);
  });

  it("drops fields it does not know, so they never reach the API", () => {
    const parsed = businessSchema.parse({
      ...good,
      slug: "hijack",
      owner_id: "x",
    });

    expect(parsed).toEqual(good);
  });

  it.each([[null], [undefined], ["text"], [[]]])(
    "refuses %j as a whole form",
    (value) => {
      expect(businessSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("serviceSchema", () => {
  const good = {
    name: "Haircut",
    description: "",
    duration: "30",
    price: "10.00",
  };

  it("turns the length into a number and leaves the price as text", () => {
    expect(serviceSchema.parse(good)).toEqual({
      name: "Haircut",
      description: "",
      duration: 30,
      price: "10.00",
    });
  });

  it("trims every field", () => {
    const parsed = serviceSchema.parse({
      name: "  Cut ",
      description: " nice ",
      duration: " 45 ",
      price: " 5 ",
    });

    expect(parsed).toEqual({
      name: "Cut",
      description: "nice",
      duration: 45,
      price: "5",
    });
  });

  it.each([
    ["1", 1],
    ["30", 30],
    ["90", 90],
    ["1440", 1440],
    ["007", 7],
  ])("reads a length of %s minutes", (text, minutes) => {
    expect(serviceSchema.parse({ ...good, duration: text }).duration).toBe(
      minutes,
    );
  });

  it.each([
    ["0", "The service must last at least 1 minute"],
    ["00", "The service must last at least 1 minute"],
    ["1441", "A service can last at most 24 hours (1440 minutes)"],
    ["99999999999", "A service can last at most 24 hours (1440 minutes)"],
    ["", "Enter the length in whole minutes"],
    ["abc", "Enter the length in whole minutes"],
    ["30.5", "Enter the length in whole minutes"],
    ["-5", "Enter the length in whole minutes"],
    ["+5", "Enter the length in whole minutes"],
    ["1e3", "Enter the length in whole minutes"],
    ["1 5", "Enter the length in whole minutes"],
    ["１２", "Enter the length in whole minutes"],
  ])("refuses the length %j", (duration, message) => {
    expect(
      errorsOf(serviceSchema.safeParse({ ...good, duration })).duration,
    ).toBe(message);
  });

  it.each([
    ["0"],
    ["10"],
    ["10.5"],
    ["10.50"],
    ["0.99"],
    ["99999999.99"],
    ["007"],
  ])("accepts the price %s", (price) => {
    expect(serviceSchema.parse({ ...good, price }).price).toBe(price);
  });

  it.each([
    [""],
    ["-1"],
    ["+1"],
    ["1,000"],
    ["10.123"],
    [".5"],
    ["10."],
    ["1e3"],
    ["abc"],
    ["$10"],
    ["100000000"],
    ["10 00"],
    ["NaN"],
    ["Infinity"],
    ["１０"],
  ])("refuses the price %j", (price) => {
    expect(errorsOf(serviceSchema.safeParse({ ...good, price })).price).toBe(
      "Enter a price like 10 or 10.50",
    );
  });

  it.each([
    ["", "Service name is required"],
    ["  ", "Service name is required"],
    ["x".repeat(101), "Service name must be at most 100 characters"],
  ])("refuses the name %j", (name, message) => {
    expect(errorsOf(serviceSchema.safeParse({ ...good, name })).name).toBe(
      message,
    );
  });

  it("allows a description of exactly 500 characters and no more", () => {
    expect(
      serviceSchema.safeParse({ ...good, description: "x".repeat(500) })
        .success,
    ).toBe(true);
    expect(
      errorsOf(
        serviceSchema.safeParse({ ...good, description: "x".repeat(501) }),
      ).description,
    ).toBe("Description must be at most 500 characters");
  });

  it("allows an empty description", () => {
    expect(
      serviceSchema.parse({ ...good, description: "   " }).description,
    ).toBe("");
  });

  it("drops fields it does not know", () => {
    const parsed = serviceSchema.parse({
      ...good,
      business_id: "x",
      is_active: false,
    });

    expect(parsed).not.toHaveProperty("business_id");
    expect(parsed).not.toHaveProperty("is_active");
  });

  it("reports every problem at once", () => {
    const errors = errorsOf(serviceSchema.safeParse({}));

    expect(Object.keys(errors).sort()).toEqual([
      "description",
      "duration",
      "name",
      "price",
    ]);
  });
});

describe("serviceEditSchema", () => {
  const good = {
    name: "Haircut",
    description: "",
    duration: "30",
    price: "10",
    is_active: true,
  };

  it("keeps the switch for offering the service", () => {
    expect(
      serviceEditSchema.parse({ ...good, is_active: false }).is_active,
    ).toBe(false);
  });

  it.each([["yes"], [1], [null], [undefined]])(
    "insists the switch is a real yes/no, not %j",
    (is_active) => {
      expect(serviceEditSchema.safeParse({ ...good, is_active }).success).toBe(
        false,
      );
    },
  );
});

describe("availabilitySchema", () => {
  const good = {
    day_of_week: "monday",
    start_time: "09:00",
    end_time: "17:00",
  };
  const parse = (over: Record<string, unknown> = {}) =>
    availabilitySchema.safeParse({ ...good, ...over });

  it("accepts a normal window", () => {
    expect(parse()).toMatchObject({ success: true, data: good });
  });

  it.each(WEEKDAYS)("accepts %s", (day) => {
    expect(parse({ day_of_week: day }).success).toBe(true);
  });

  it.each([["Monday"], ["mon"], [""], [1], [null], [undefined]])(
    "refuses %j as a day",
    (day) => {
      expect(errorsOf(parse({ day_of_week: day }))).toHaveProperty(
        "day_of_week",
      );
    },
  );

  it.each([["00:01"], ["09:05"], ["12:30"], ["23:59"]])(
    "accepts %s as a time",
    (time) => {
      expect(parse({ start_time: "00:00", end_time: time }).success).toBe(true);
      expect(parse({ start_time: time, end_time: "23:59" }).success).toBe(
        time !== "23:59",
      );
    },
  );

  it.each([
    ["9:00"],
    ["24:00"],
    ["12:60"],
    ["09:00:00"],
    ["09.00"],
    ["9am"],
    [" 09:00"],
    [""],
    ["aa:bb"],
  ])("refuses %j as a time", (time) => {
    expect(errorsOf(parse({ start_time: time }))).toHaveProperty("start_time");
    expect(errorsOf(parse({ end_time: time }))).toHaveProperty("end_time");
  });

  it("says which field is wrong in words", () => {
    expect(errorsOf(parse({ start_time: "" }))).toEqual({
      start_time: "Start time must be a time like 09:30",
    });
    expect(errorsOf(parse({ end_time: "x" }))).toEqual({
      end_time: "End time must be a time like 09:30",
    });
  });

  it.each([
    ["17:00", "09:00"],
    ["09:00", "09:00"],
    ["09:01", "09:00"],
    ["23:59", "00:00"],
  ])("refuses a window from %s to %s", (start, end) => {
    expect(errorsOf(parse({ start_time: start, end_time: end }))).toEqual({
      end_time: "End time must be after the start time",
    });
  });

  it("accepts the shortest and the longest windows", () => {
    expect(parse({ start_time: "09:00", end_time: "09:01" }).success).toBe(
      true,
    );
    expect(parse({ start_time: "00:00", end_time: "23:59" }).success).toBe(
      true,
    );
  });

  it("keeps nothing it was not asked for", () => {
    const result = parse({ id: "x", business_id: "y" });

    expect(result.success && result.data).toEqual(good);
  });
});
