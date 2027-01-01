import createClient from "openapi-fetch";

import { ApiError, networkError, parseApiError } from "./errors";
import type { paths } from "./schema";

/** Long enough for a slow database, short enough that a page never hangs. */
export const DEFAULT_TIMEOUT_MS = 10_000;

export type ApiClientOptions = {
  baseUrl: string;
  /** Sent as "Authorization: Bearer ...". Leave out for public endpoints. */
  accessToken?: string;
  /** Extra headers on every request (for example X-Forwarded-For). */
  headers?: Record<string, string>;
  /** Give up on a request after this long (default 10 seconds). */
  timeoutMs?: number;
  /** Replace fetch, for tests. */
  fetch?: (request: Request) => Promise<Response>;
};

/**
 * A client whose paths, parameters and responses are all typed from the API's
 * own OpenAPI description (see `pnpm gen:api`). Rename a field in the backend,
 * regenerate, and every place that used the old name stops compiling.
 *
 * It returns `{ data, error, response }` and never throws for HTTP errors; use
 * `unwrap` to turn that into either the data or a thrown ApiError.
 */
export function createApiClient(options: ApiClientOptions) {
  const headers: Record<string, string> = { ...options.headers };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  const send = options.fetch ?? ((request: Request) => fetch(request));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return createClient<paths>({
    baseUrl: options.baseUrl,
    headers,
    // Responses are never cached here: bookings and slots change constantly.
    cache: "no-store",
    fetch: async (request) => {
      try {
        return await send(
          new Request(request, { signal: AbortSignal.timeout(timeoutMs) }),
        );
      } catch {
        // Offline, DNS failure, refused connection, timeout...
        throw networkError();
      }
    },
  });
}

export type ApiClient = ReturnType<typeof createApiClient>;

type Result<T> = {
  data?: T;
  error?: unknown;
  response: Response;
};

/** The data of a successful call, or a thrown ApiError describing the failure. */
export async function unwrap<T>(pending: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await pending;

  if (!response.ok) {
    throw parseApiError(
      response.status,
      error,
      response.headers.get("retry-after"),
    );
  }

  // 204 No Content has no body, so `data` is legitimately undefined.
  return data as T;
}

export { ApiError };
