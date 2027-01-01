import { ACCESS_COOKIE, REFRESH_COOKIE } from "./constants";

export type Tokens = {
  access_token: string;
  refresh_token: string;
};

export type CookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
};

export type SessionCookie = {
  name: string;
  value: string;
  options: CookieOptions;
};

/**
 * When a JWT expires, in seconds since 1970, or null if it cannot be read.
 *
 * This only reads the date to decide how long to keep a cookie and when to
 * refresh. It does NOT check the signature: the backend does that on every
 * request, and nothing here trusts the token's contents.
 */
export function tokenExpiry(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const payload: unknown = JSON.parse(atob(padded));

    if (typeof payload !== "object" || payload === null) return null;
    const exp = (payload as { exp?: unknown }).exp;
    return typeof exp === "number" && Number.isFinite(exp) ? exp : null;
  } catch {
    return null;
  }
}

/** Whole seconds until the token expires (negative once it has), or null. */
export function secondsLeft(token: string, nowSeconds: number): number | null {
  const exp = tokenExpiry(token);
  return exp === null ? null : Math.floor(exp - nowSeconds);
}

/**
 * The two cookies that make up a login.
 *
 * httpOnly keeps them out of reach of any script on the page, and each cookie
 * lives exactly as long as its token, so an expired one simply disappears.
 * Returns null when a token has no readable expiry or is already expired: we
 * never store a cookie we cannot reason about.
 */
export function sessionCookies(
  tokens: Tokens,
  options: { nowSeconds: number; secure: boolean },
): SessionCookie[] | null {
  const entries = [
    [ACCESS_COOKIE, tokens.access_token],
    [REFRESH_COOKIE, tokens.refresh_token],
  ] as const;

  const cookies: SessionCookie[] = [];
  for (const [name, value] of entries) {
    const left = secondsLeft(value, options.nowSeconds);
    if (left === null || left <= 0) return null;

    cookies.push({
      name,
      value,
      options: {
        httpOnly: true,
        secure: options.secure,
        sameSite: "lax",
        path: "/",
        maxAge: left,
      },
    });
  }

  return cookies;
}
