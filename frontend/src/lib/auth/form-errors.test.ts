import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ApiError } from "@/lib/api/errors";

import {
  fieldErrorsFromZod,
  formResultFromError,
  waitText,
} from "./form-errors";

describe("waitText", () => {
  it.each([
    [1, "1 second"],
    [2, "2 seconds"],
    [59, "59 seconds"],
    [60, "1 minute"],
    [61, "2 minutes"],
    [120, "2 minutes"],
    [600, "10 minutes"],
  ])("%i seconds reads as %s", (seconds, text) => {
    expect(waitText(seconds)).toBe(text);
  });
});

describe("fieldErrorsFromZod", () => {
  it("keeps the first message of each field", () => {
    const schema = z.object({
      a: z.string().min(3, "too short").regex(/^x/, "must start with x"),
      b: z.number("must be a number"),
    });

    const result = schema.safeParse({ a: "a", b: "no" });

    expect(fieldErrorsFromZod(result.error!)).toEqual({
      a: "too short",
      b: "must be a number",
    });
  });
});

describe("formResultFromError", () => {
  it("shows the API's message for a refusal", () => {
    expect(
      formResultFromError(new ApiError(401, "Invalid credentials")),
    ).toEqual({
      ok: false,
      message: "Invalid credentials",
    });
  });

  it("puts field messages under their fields", () => {
    const error = new ApiError(422, "Some of the details are not valid.", {
      fieldErrors: { email: "not an email" },
    });

    expect(formResultFromError(error)).toEqual({
      ok: false,
      fieldErrors: { email: "not an email" },
    });
  });

  it("says when to try again after a rate limit", () => {
    const error = new ApiError(429, "Too many requests.", { retryAfter: 90 });

    expect(formResultFromError(error).message).toBe(
      "Too many attempts. Please try again in 2 minutes.",
    );
  });

  it("copes with a rate limit that did not say how long", () => {
    expect(formResultFromError(new ApiError(429, "x")).message).toBe(
      "Too many attempts. Please try again later.",
    );
  });

  it("attaches a conflict to the field it is about", () => {
    const error = new ApiError(409, "User with this email already exists");

    expect(formResultFromError(error, { duplicateField: "email" })).toEqual({
      ok: false,
      fieldErrors: { email: "User with this email already exists" },
    });
  });

  it("shows a conflict as a plain message when no field is named", () => {
    const result = formResultFromError(new ApiError(409, "Conflict!"));

    expect(result).toEqual({ ok: false, message: "Conflict!" });
  });

  it("shows a network failure in words", () => {
    const result = formResultFromError(
      new ApiError(0, "Could not reach the server."),
    );

    expect(result.message).toBe("Could not reach the server.");
  });

  it.each([
    [new Error("TypeError: secret stack detail")],
    ["text"],
    [null],
    [undefined],
  ])("never shows details of an unexpected error (%j)", (error) => {
    expect(formResultFromError(error)).toEqual({
      ok: false,
      message: "Something went wrong. Please try again.",
    });
  });
});
