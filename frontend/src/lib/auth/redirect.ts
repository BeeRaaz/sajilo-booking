import { DEFAULT_AFTER_LOGIN } from "./constants";

/**
 * Where to send someone after login, taken from the "?next=" part of the URL.
 *
 * Anyone can put anything in that URL, so only paths on this site are allowed:
 * otherwise a link to /login?next=https://evil.example would bounce a freshly
 * logged-in user onto an attacker's page.
 */
export function safeNextPath(
  value: string | string[] | null | undefined,
  fallback: string = DEFAULT_AFTER_LOGIN,
): string {
  if (typeof value !== "string") return fallback;

  // Browsers ignore tabs and newlines inside URLs, so "/\t/evil.com" would
  // become "//evil.com". Reject them (and any other control character).
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;

  // Must be a path on this site: one leading slash, and not "//host" or the
  // "/\host" form some browsers treat the same way.
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  ) {
    return fallback;
  }

  // Never bounce back to the pages people use to log in.
  const path = value.split(/[?#]/)[0];
  if (path === "/login" || path === "/signup") return fallback;

  return value;
}
