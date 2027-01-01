"use server";

import { redirect } from "next/navigation";

import { unwrap } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";

import { LOGIN_PATH } from "./constants";
import { fieldErrorsFromZod, formResultFromError } from "./form-errors";
import { safeNextPath } from "./redirect";
import { loginSchema, signupSchema, type FormResult } from "./schemas";
import { clearTokens, readTokens, saveTokens } from "./session";

// Everything a browser sends to a Server Action is untrusted input, exactly
// like a request body: it is checked again here, whatever the form checked.

const SESSION_FAILED: FormResult = {
  ok: false,
  message: "Could not start your session. Please try again.",
};

/**
 * Log in. Redirects on success, so it only ever returns a failure.
 * `next` is where to go afterwards; it is checked before use.
 */
export async function loginAction(
  values: unknown,
  next?: string,
): Promise<FormResult> {
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  let tokens;
  try {
    tokens = await unwrap(
      serverApi().POST("/auth/login", { body: parsed.data }),
    );
  } catch (error) {
    return formResultFromError(error);
  }

  if (!(await saveTokens(tokens))) return SESSION_FAILED;

  // Outside the try: redirect() works by throwing.
  redirect(safeNextPath(next));
}

/** Create an account, log in to it, and go to the dashboard. */
export async function signupAction(values: unknown): Promise<FormResult> {
  const parsed = signupSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  try {
    await unwrap(serverApi().POST("/auth/signup", { body: parsed.data }));
  } catch (error) {
    return formResultFromError(error, { duplicateField: "email" });
  }

  let tokens;
  try {
    tokens = await unwrap(
      serverApi().POST("/auth/login", {
        body: { email: parsed.data.email, password: parsed.data.password },
      }),
    );
  } catch {
    // The account exists; only the automatic login failed (for example, the
    // rate limit). Do not show an error for something that mostly worked.
    redirect(`${LOGIN_PATH}?created=1`);
  }

  if (!(await saveTokens(tokens))) redirect(`${LOGIN_PATH}?created=1`);

  redirect(safeNextPath(undefined));
}

/** Log out: end the session on the backend, forget the cookies, show login. */
export async function logoutAction(): Promise<void> {
  const { refreshToken } = await readTokens();

  if (refreshToken) {
    try {
      await unwrap(
        serverApi().POST("/auth/logout", {
          body: { refresh_token: refreshToken },
        }),
      );
    } catch {
      // Best effort. Whether or not the backend could be told, this browser
      // must forget the session: logging out never fails from the user's side.
    }
  }

  await clearTokens();
  redirect(LOGIN_PATH);
}
