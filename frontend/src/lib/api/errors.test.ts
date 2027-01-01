import { describe, expect, it } from "vitest";

import {
  ApiError,
  NETWORK_ERROR_STATUS,
  networkError,
  parseApiError,
} from "./errors";

describe("parseApiError", () => {
  it("uses the API's own message when it sends one", () => {
    const error = parseApiError(409, {
      detail: "User with this email already exists",
    });

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.message).toBe("User with this email already exists");
    expect(error.fieldErrors).toEqual({});
  });

  it("turns validation errors into one message per field", () => {
    const error = parseApiError(422, {
      detail: [
        {
          loc: ["body", "email"],
          msg: "value is not a valid email address",
          type: "x",
        },
        {
          loc: ["body", "password"],
          msg: "String should have at least 12 characters",
          type: "x",
        },
      ],
    });

    expect(error.status).toBe(422);
    expect(error.fieldErrors).toEqual({
      email: "value is not a valid email address",
      password: "String should have at least 12 characters",
    });
    expect(error.message).toBe("Some of the details are not valid.");
  });

  it("keeps the first message when a field has several", () => {
    const error = parseApiError(422, {
      detail: [
        { loc: ["body", "name"], msg: "first" },
        { loc: ["body", "name"], msg: "second" },
      ],
    });

    expect(error.fieldErrors).toEqual({ name: "first" });
  });

  it("uses the last part of the location, so query and nested fields work", () => {
    const error = parseApiError(422, {
      detail: [
        { loc: ["query", "date"], msg: "bad date" },
        { loc: ["body", "client", "phone"], msg: "bad phone" },
        { loc: ["path", 0], msg: "bad id" },
      ],
    });

    expect(error.fieldErrors).toEqual({
      date: "bad date",
      phone: "bad phone",
      "0": "bad id",
    });
  });

  it("skips validation items it cannot read instead of crashing", () => {
    const error = parseApiError(422, {
      detail: [
        null,
        "text",
        { loc: [], msg: "no place" },
        { loc: ["body", "a"] },
        { loc: ["body", "ok"], msg: "fine" },
      ],
    });

    expect(error.fieldErrors).toEqual({ ok: "fine" });
  });

  it("falls back to a friendly message when no field could be read", () => {
    const error = parseApiError(422, { detail: [{ nonsense: true }] });

    expect(error.message).toBe("Some of the details are not valid.");
    expect(error.fieldErrors).toEqual({});
  });

  it.each([
    [400, "That request was not valid."],
    [401, "Please log in to continue."],
    [403, "You are not allowed to do that."],
    [404, "We could not find that."],
    [409, "That conflicts with something that already exists."],
    [429, "Too many requests. Please wait a moment and try again."],
    [500, "Something went wrong on our side. Please try again."],
    [502, "Something went wrong on our side. Please try again."],
    [503, "Something went wrong on our side. Please try again."],
    [418, "Something went wrong."],
  ])("has a readable message for status %i", (status, message) => {
    expect(parseApiError(status, undefined).message).toBe(message);
  });

  it.each([
    ["an HTML error page", "<html>Bad gateway</html>"],
    ["an empty body", undefined],
    ["null", null],
    ["an array", ["detail"]],
    ["a number", 42],
    ["an object without detail", { message: "nope" }],
    ["an empty detail", { detail: "   " }],
    ["a detail of the wrong type", { detail: 7 }],
  ])("does not trust %s", (_name, body) => {
    const error = parseApiError(502, body);

    expect(error.message).toBe(
      "Something went wrong on our side. Please try again.",
    );
    expect(error.fieldErrors).toEqual({});
  });

  describe("retry-after", () => {
    it("reads the seconds to wait", () => {
      expect(
        parseApiError(429, { detail: "Too many requests." }, "30").retryAfter,
      ).toBe(30);
    });

    it("rounds fractions up, so we never retry too early", () => {
      expect(parseApiError(429, undefined, "1.2").retryAfter).toBe(2);
    });

    it.each([["soon"], ["0"], ["-5"], [""], ["Wed, 21 Oct 2030 07:28:00 GMT"]])(
      "ignores the unusable value %j",
      (value) => {
        expect(parseApiError(429, undefined, value).retryAfter).toBeUndefined();
      },
    );

    it("is absent when the header is", () => {
      expect(parseApiError(429, undefined, null).retryAfter).toBeUndefined();
    });
  });
});

describe("networkError", () => {
  it("has its own status so the UI can tell it apart from a server answer", () => {
    const error = networkError();

    expect(error.status).toBe(NETWORK_ERROR_STATUS);
    // Callers compare against 0, so the value itself is part of the contract.
    expect(error.status).toBe(0);
    expect(error.message).toContain("Could not reach the server");
  });
});
