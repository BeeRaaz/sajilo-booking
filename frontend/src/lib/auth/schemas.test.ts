import { describe, expect, it } from "vitest";

import { loginSchema, signupSchema } from "./schemas";

const goodSignup = {
  first_name: "Asha",
  last_name: "Gurung",
  email: "asha@example.com",
  password: "a-long-enough-password",
};

const errorsOf = (result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) =>
  Object.fromEntries(
    (result.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]),
  );

describe("signupSchema", () => {
  it("accepts a good form", () => {
    expect(signupSchema.safeParse(goodSignup).success).toBe(true);
  });

  it("trims names and the email", () => {
    const parsed = signupSchema.parse({
      ...goodSignup,
      first_name: "  Asha ",
      email: "  asha@example.com  ",
    });

    expect(parsed.first_name).toBe("Asha");
    expect(parsed.email).toBe("asha@example.com");
  });

  it("leaves the password exactly as typed, spaces included", () => {
    const parsed = signupSchema.parse({
      ...goodSignup,
      password: "  spaces around me  ",
    });

    expect(parsed.password).toBe("  spaces around me  ");
  });

  it.each([
    [11, false],
    [12, true],
    [128, true],
    [129, false],
  ])("a %i character password is accepted: %s", (length, ok) => {
    const result = signupSchema.safeParse({
      ...goodSignup,
      password: "x".repeat(length),
    });

    expect(result.success).toBe(ok);
  });

  it.each([
    ["first_name", "", "First name is required"],
    ["first_name", "   ", "First name is required"],
    [
      "first_name",
      "x".repeat(101),
      "First name must be at most 100 characters",
    ],
    ["last_name", "", "Last name is required"],
    ["email", "", "Email is required"],
    ["email", "not-an-email", "Enter a valid email address"],
    ["email", "a@", "Enter a valid email address"],
    ["password", "short", "Password must be at least 12 characters"],
  ])("rejects %s = %j", (field, value, message) => {
    const result = signupSchema.safeParse({ ...goodSignup, [field]: value });

    expect(errorsOf(result)[field]).toBe(message);
  });

  it("accepts a name of exactly 100 characters", () => {
    expect(
      signupSchema.safeParse({ ...goodSignup, first_name: "x".repeat(100) })
        .success,
    ).toBe(true);
  });

  it("reports every problem at once", () => {
    const errors = errorsOf(signupSchema.safeParse({}));

    expect(Object.keys(errors).sort()).toEqual([
      "email",
      "first_name",
      "last_name",
      "password",
    ]);
  });

  it("drops fields it does not know, so they never reach the API", () => {
    const parsed = signupSchema.parse({ ...goodSignup, is_admin: true });

    expect(parsed).not.toHaveProperty("is_admin");
  });

  it.each([[null], [undefined], ["text"], [42], [[]]])(
    "rejects %j as a whole form",
    (value) => {
      expect(signupSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("loginSchema", () => {
  it("accepts an email and a password", () => {
    expect(
      loginSchema.safeParse({ email: "a@example.com", password: "x" }).success,
    ).toBe(true);
  });

  it("does not enforce the signup length, so an old short password can still log in", () => {
    expect(
      loginSchema.safeParse({ email: "a@example.com", password: "short" })
        .success,
    ).toBe(true);
  });

  it.each([
    ["email", "", "Email is required"],
    ["email", "nope", "Enter a valid email address"],
    ["password", "", "Password is required"],
    ["password", "x".repeat(129), "Password must be at most 128 characters"],
  ])("rejects %s = %j", (field, value, message) => {
    const result = loginSchema.safeParse({
      email: "a@example.com",
      password: "x",
      [field]: value,
    });

    expect(errorsOf(result)[field]).toBe(message);
  });

  it("drops fields it does not know", () => {
    const parsed = loginSchema.parse({
      email: "a@example.com",
      password: "x",
      role: "admin",
    });

    expect(parsed).not.toHaveProperty("role");
  });
});
