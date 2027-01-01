import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";

import { unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

import { LOGIN_PATH } from "./constants";
import { readTokens } from "./session";

/** Where a request with a dead session is sent so its cookies get cleared. */
export const SESSION_EXPIRED_PATH = "/session-expired";

/** The few fields pages are allowed to see. */
export type CurrentUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
};

/**
 * The logged-in user, or a redirect to the login page.
 *
 * This is the real login check. The proxy in front of the app only peeks at
 * cookies to save a round trip; it cannot tell whether a token is still
 * accepted. Call this in every layout or page that needs a user, as close to
 * the data as possible. The answer is remembered for the rest of the request.
 */
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const { accessToken } = await readTokens();
  if (!accessToken) redirect(LOGIN_PATH);

  try {
    const user = await unwrap(serverApi(accessToken).GET("/auth/me"));
    return {
      id: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
    };
  } catch (error) {
    // The cookie is there but the backend refuses it (revoked, logged out
    // elsewhere). Cookies cannot be cleared while a page renders, so hand over
    // to a route that can: sending them to /login directly would bounce them
    // straight back here.
    if (error instanceof ApiError && error.status === 401) {
      redirect(SESSION_EXPIRED_PATH);
    }
    throw error;
  }
});
