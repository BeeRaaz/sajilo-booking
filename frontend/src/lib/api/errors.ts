/** What went wrong when calling the API, in a shape the UI can show. */
export class ApiError extends Error {
  readonly status: number;
  /** Per-field messages for a rejected form, keyed by field name. */
  readonly fieldErrors: Record<string, string>;
  /** Seconds to wait before retrying, when the API said so (429). */
  readonly retryAfter?: number;

  constructor(
    status: number,
    message: string,
    options: { fieldErrors?: Record<string, string>; retryAfter?: number } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = options.fieldErrors ?? {};
    this.retryAfter = options.retryAfter;
  }
}

/** Status 0 stands for "no answer at all": offline, timed out, server down. */
export const NETWORK_ERROR_STATUS = 0;

const FALLBACK_MESSAGES: Record<number, string> = {
  [NETWORK_ERROR_STATUS]:
    "Could not reach the server. Check your connection and try again.",
  400: "That request was not valid.",
  401: "Please log in to continue.",
  403: "You are not allowed to do that.",
  404: "We could not find that.",
  409: "That conflicts with something that already exists.",
  422: "Some of the details are not valid.",
  429: "Too many requests. Please wait a moment and try again.",
};

const SERVER_ERROR_MESSAGE =
  "Something went wrong on our side. Please try again.";

function fallbackMessage(status: number): string {
  return (
    FALLBACK_MESSAGES[status] ??
    (status >= 500 ? SERVER_ERROR_MESSAGE : "Something went wrong.")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** FastAPI reports bad input as [{ loc: ["body", "email"], msg: "..." }, ...]. */
function fieldErrorsFrom(detail: unknown[]): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const item of detail) {
    if (!isRecord(item) || typeof item.msg !== "string") continue;
    if (!Array.isArray(item.loc) || item.loc.length === 0) continue;

    const field = String(item.loc[item.loc.length - 1]);
    // The first message for a field is the most useful one.
    errors[field] ??= item.msg;
  }

  return errors;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (value === null) return undefined;

  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds)
    : undefined;
}

/**
 * Turn an error response into an ApiError.
 *
 * `body` is whatever the response contained, already parsed if it was JSON.
 * Anything unexpected (an HTML error page from a proxy, an empty body) falls
 * back to a generic message for the status code, so callers always get
 * something they can show.
 */
export function parseApiError(
  status: number,
  body: unknown,
  retryAfterHeader: string | null = null,
): ApiError {
  const retryAfter = parseRetryAfter(retryAfterHeader);
  const detail = isRecord(body) ? body.detail : undefined;

  if (typeof detail === "string" && detail.trim() !== "") {
    return new ApiError(status, detail, { retryAfter });
  }

  if (Array.isArray(detail)) {
    const fieldErrors = fieldErrorsFrom(detail);
    if (Object.keys(fieldErrors).length > 0) {
      return new ApiError(status, fallbackMessage(status), {
        fieldErrors,
        retryAfter,
      });
    }
  }

  return new ApiError(status, fallbackMessage(status), { retryAfter });
}

export function networkError(): ApiError {
  return new ApiError(
    NETWORK_ERROR_STATUS,
    fallbackMessage(NETWORK_ERROR_STATUS),
  );
}
