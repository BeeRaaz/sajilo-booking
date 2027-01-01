import "server-only";

import { notFound, redirect } from "next/navigation";

import { type ApiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

import { LOGIN_PATH } from "./constants";
import { SESSION_EXPIRED_PATH } from "./dal";
import { formResultFromError } from "./form-errors";
import { readTokens } from "./session";
import type { FormResult } from "./schemas";

/** An API client acting as the logged-in visitor (or a redirect to log in). */
export async function authedApi(): Promise<ApiClient> {
  const { accessToken } = await readTokens();
  if (!accessToken) redirect(LOGIN_PATH);

  return serverApi(accessToken);
}

/**
 * For pages: run API calls as the visitor and return the result.
 *
 * - The API refuses the login (401): go clear the dead session.
 * - Not found, or an id that is not even a valid id (404, 422): show the
 *   not-found page. The API answers 404 for other people's data too, so a
 *   visitor cannot tell "does not exist" from "not yours".
 * - Anything else is a real failure: it throws, and the error page shows.
 */
export async function readAsUser<T>(
  run: (api: ApiClient) => Promise<T>,
): Promise<T> {
  const api = await authedApi();

  let failure: ApiError;
  try {
    return await run(api);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    failure = error;
  }

  // Outside the try: redirect() and notFound() work by throwing.
  if (failure.status === 401) redirect(SESSION_EXPIRED_PATH);
  if (failure.status === 404 || failure.status === 422) notFound();
  throw failure;
}

/**
 * For Server Actions: run API calls as the visitor, and report a refusal in a
 * form the page can show instead of throwing.
 *
 * A dead session (401) is still a redirect, never a form message.
 */
export async function attemptAsUser<T>(
  run: (api: ApiClient) => Promise<T>,
  options: { duplicateField?: string } = {},
): Promise<{ ok: true; data: T } | FormResult> {
  const api = await authedApi();

  let failure: ApiError;
  try {
    return { ok: true, data: await run(api) };
  } catch (error) {
    // Only the API saying no belongs in a form. Anything else is a bug, or
    // Next.js's own redirect()/notFound(), which work by throwing: showing
    // those as "something went wrong" would hide them.
    if (!(error instanceof ApiError)) throw error;
    failure = error;
  }

  if (failure.status === 401) redirect(SESSION_EXPIRED_PATH);
  return formResultFromError(failure, options);
}
