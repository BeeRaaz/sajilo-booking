import "server-only";

import { cookies } from "next/headers";

import { ACCESS_COOKIE, REFRESH_COOKIE } from "./constants";
import { sessionCookies, type Tokens } from "./tokens";

/** The tokens in this visitor's cookies (server-side only, never sent to pages). */
export async function readTokens(): Promise<{
  accessToken?: string;
  refreshToken?: string;
}> {
  const store = await cookies();

  return {
    accessToken: store.get(ACCESS_COOKIE)?.value,
    refreshToken: store.get(REFRESH_COOKIE)?.value,
  };
}

/** Log in: store both tokens. Returns false, storing nothing, if they look wrong. */
export async function saveTokens(tokens: Tokens): Promise<boolean> {
  const list = sessionCookies(tokens, {
    nowSeconds: Date.now() / 1000,
    secure: process.env.NODE_ENV === "production",
  });
  if (!list) return false;

  const store = await cookies();
  for (const { name, value, options } of list) {
    store.set(name, value, options);
  }
  return true;
}

/** Log out: forget both tokens. */
export async function clearTokens(): Promise<void> {
  const store = await cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
}
