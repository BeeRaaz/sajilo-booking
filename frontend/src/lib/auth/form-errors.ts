import type { ZodError } from "zod";

import { ApiError } from "@/lib/api/errors";

import type { FormResult } from "./schemas";

/** "in 45 seconds", "in 3 minutes": people do not think in 180 seconds. */
export function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;

  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/** Field messages from a failed zod check: the first message for each field. */
export function fieldErrorsFromZod(error: ZodError): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "");
    if (field) errors[field] ??= issue.message;
  }

  return errors;
}

/**
 * What to show the visitor when the API refused a form.
 *
 * `duplicateField` names the field a 409 is about (for signup, the email).
 */
export function formResultFromError(
  error: unknown,
  options: { duplicateField?: string } = {},
): FormResult {
  if (!(error instanceof ApiError)) {
    return { ok: false, message: "Something went wrong. Please try again." };
  }

  if (error.status === 429) {
    const wait = error.retryAfter
      ? ` in ${waitText(error.retryAfter)}`
      : " later";
    return {
      ok: false,
      message: `Too many attempts. Please try again${wait}.`,
    };
  }

  if (error.status === 409 && options.duplicateField) {
    return {
      ok: false,
      fieldErrors: { [options.duplicateField]: error.message },
    };
  }

  if (Object.keys(error.fieldErrors).length > 0) {
    return { ok: false, fieldErrors: error.fieldErrors };
  }

  return { ok: false, message: error.message };
}
