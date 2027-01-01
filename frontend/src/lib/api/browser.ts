import { publicApiUrl } from "@/lib/config";

import { createApiClient } from "./client";

/**
 * The API client for code running in a visitor's browser. It can only call the
 * public endpoints (the booking flow): logged-in owner features go through the
 * Next.js server instead, so access tokens never sit in browser JavaScript.
 *
 * Calling the API straight from the browser also means each visitor has their
 * own address as far as the API's rate limits are concerned.
 */
export function browserApi() {
  return createApiClient({ baseUrl: publicApiUrl() });
}
