import { describe, expect, it } from "vitest";

import { clientSchema } from "./schemas";

const good = {
  first_name: "Sita",
  last_name: "Rai",
  email: "sita@example.com",
  phone: "+977 9801234567",
};

const errorsOf = (over: Record<string, unknown>) => {
  const result = clientSchema.safeParse({ ...good, ...over });
  const messages: Record<string, string> = {};
  for (const issue of result.error?.issues ?? []) {
    messages[String(issue.path[0])] ??= issue.message;
  }
  return messages;
};

describe("clientSchema", () => {
  it("accepts normal details, unchanged", () => {
    expect(clientSchema.parse(good)).toEqual(good);
  });

  it("trims every field", () => {
    expect(
      clientSchema.parse({
        first_name: "  Sita ",
        last_name: " Rai ",
        email: " sita@example.com ",
        phone: "  9801234567 ",
      }),
    ).toEqual({
      first_name: "Sita",
      last_name: "Rai",
      email: "sita@example.com",
      phone: "9801234567",
    });
  });

  it("asks for every field when all are empty", () => {
    expect(
      errorsOf({ first_name: "", last_name: "", email: "", phone: "" }),
    ).toEqual({
      first_name: "First name is required",
      last_name: "Last name is required",
      email: "Email is required",
      phone: "Phone number is required",
    });
  });

  it("treats spaces alone as empty", () => {
    expect(errorsOf({ first_name: "   " })).toEqual({
      first_name: "First name is required",
    });
  });

  it("allows names up to 100 characters and no more", () => {
    expect(errorsOf({ first_name: "a".repeat(100) })).toEqual({});
    expect(errorsOf({ last_name: "a".repeat(101) })).toEqual({
      last_name: "Last name must be at most 100 characters",
    });
  });

  it.each([
    ["sita"],
    ["sita@"],
    ["@example.com"],
    ["sita@example"],
    ["a b@c.com"],
  ])("refuses %j as an email", (email) => {
    expect(errorsOf({ email })).toEqual({
      email: "Enter a valid email address",
    });
  });

  it.each([
    ["+977 9801234567"],
    ["9801234567"],
    ["+977-98 (01) 234.567"],
    ["(01) 555-1234"],
    ["1234567"],
    ["12345678901234567890"],
  ])("accepts %j as a phone number", (phone) => {
    expect(errorsOf({ phone })).toEqual({});
  });

  it.each([
    ["123456"],
    ["abcdefghij"],
    ["98012x4567"],
    ["++9779801234567"],
    ["123456789012345678901"],
    ["-------"],
    ["123456-"],
    ["12 34 56"],
    ["(123) 456"],
    ["() () () ()"],
  ])("refuses %j as a phone number", (phone) => {
    expect(errorsOf({ phone })).toHaveProperty("phone");
  });

  it("explains a phone number that is far too long differently", () => {
    expect(errorsOf({ phone: "1".repeat(26) })).toEqual({
      phone: "Phone number is too long",
    });
  });
});
