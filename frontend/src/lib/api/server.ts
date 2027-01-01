import "server-only";

import { serverApiUrl } from "@/lib/config";

import { createApiClient } from "./client";

/**
 * The API client for code that runs on the Next.js server (Server Components,
 * Server Actions, Route Handlers). Pass the visitor's access token to act as
 * them. The token itself never reaches the browser.
 */
export function serverApi(accessToken?: string) {
  return createApiClient({ baseUrl: serverApiUrl(), accessToken });
}
