/**
 * Where the backend API lives.
 *
 * Two addresses, because the same API is reached from two places:
 *  - NEXT_PUBLIC_API_URL: what a visitor's browser calls. It is baked into the
 *    JavaScript at build time, so it must be a public address.
 *  - API_URL: what the Next.js server calls. Inside Docker this is the
 *    internal service name (http://backend:8000); it is never sent to browsers.
 *    When unset, the public address is used.
 */

const DEFAULT_API_URL = "http://localhost:8000";

export function trimTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

/** For code that runs in the browser (and anywhere else). */
export function publicApiUrl(): string {
  // Must be written out in full: Next.js replaces this exact expression.
  const value = process.env.NEXT_PUBLIC_API_URL?.trim();
  return trimTrailingSlashes(value || DEFAULT_API_URL);
}

/** For code that runs on the Next.js server only. */
export function serverApiUrl(): string {
  const value = process.env.API_URL?.trim();
  return value ? trimTrailingSlashes(value) : publicApiUrl();
}
