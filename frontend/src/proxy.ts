import { NextResponse, type NextRequest } from "next/server";

import {
  ACCESS_COOKIE,
  DEFAULT_AFTER_LOGIN,
  LOGIN_PATH,
  REFRESH_COOKIE,
  SIGNUP_PATH,
} from "@/lib/auth/constants";
import { refreshSession } from "@/lib/auth/refresh-session";
import { sessionState } from "@/lib/auth/session-state";
import { sessionCookies, type SessionCookie } from "@/lib/auth/tokens";

/**
 * Keeps logged-in visitors logged in, and sends everyone else to the login page.
 *
 * Two jobs, both done with cookies only (no database, no slow calls):
 *  1. If the access token ran out but a refresh token remains, get a new pair
 *     and store it, so the visitor never sees a "please log in again".
 *  2. Redirect: visitors without a session away from /dashboard, and
 *     logged-in ones away from the login and signup pages.
 *
 * This is a convenience, not the security boundary. Whether a token is really
 * accepted is checked by the backend and by requireUser() where data is read.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const onAuthPage = pathname === LOGIN_PATH || pathname === SIGNUP_PATH;

  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const nowSeconds = Date.now() / 1000;

  let loggedIn = false;
  let newCookies: SessionCookie[] | null = null;
  let sessionIsDead = false;

  const state = sessionState({ accessToken, refreshToken, nowSeconds });
  if (state === "valid") {
    loggedIn = true;
  } else if (state === "needs-refresh" && refreshToken) {
    const result = await refreshSession(refreshToken);

    if (result.ok) {
      newCookies = sessionCookies(result.tokens, {
        nowSeconds: Date.now() / 1000,
        secure: process.env.NODE_ENV === "production",
      });
      loggedIn = newCookies !== null;
    } else if (result.reason === "rejected") {
      sessionIsDead = true;
    }
    // "unavailable": the backend could not be asked. Keep the cookies, so the
    // visitor is not logged out by a hiccup, and just treat them as not
    // logged in for this request.
  }

  const finish = (response: NextResponse) => {
    for (const { name, value, options } of newCookies ?? []) {
      response.cookies.set(name, value, options);
    }
    if (sessionIsDead) {
      response.cookies.delete(ACCESS_COOKIE);
      response.cookies.delete(REFRESH_COOKIE);
    }
    return response;
  };

  if (onAuthPage) {
    if (loggedIn) {
      return finish(
        NextResponse.redirect(new URL(DEFAULT_AFTER_LOGIN, request.url)),
      );
    }
    return finish(NextResponse.next());
  }

  if (!loggedIn) {
    const login = new URL(LOGIN_PATH, request.url);
    login.searchParams.set("next", pathname + search);
    return finish(NextResponse.redirect(login));
  }

  // Hand the new tokens to the page being rendered too: it reads the request's
  // cookies, and the browser has not received the new ones yet.
  for (const { name, value } of newCookies ?? []) {
    request.cookies.set(name, value);
  }
  return finish(NextResponse.next({ request }));
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/signup"],
};
