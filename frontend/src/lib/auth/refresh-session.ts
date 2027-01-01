import { createApiClient } from "@/lib/api/client";
import { serverApiUrl } from "@/lib/config";

import { createRefresher, type RefreshResult } from "./refresh";

async function callBackend(refreshToken: string): Promise<RefreshResult> {
  const api = createApiClient({ baseUrl: serverApiUrl() });

  try {
    const { data, response } = await api.POST("/auth/refresh", {
      body: { refresh_token: refreshToken },
    });

    // A 200 with the wrong shape (a proxy's error page, a changed API) must not
    // be mistaken for a login: the tokens would be undefined.
    if (
      response.ok &&
      typeof data?.access_token === "string" &&
      typeof data.refresh_token === "string"
    ) {
      return {
        ok: true,
        tokens: {
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        },
      };
    }

    // 401 means this refresh token is finished. Anything else (429, 5xx...)
    // says nothing about the token, so it must not log anyone out.
    return {
      ok: false,
      reason: response.status === 401 ? "rejected" : "unavailable",
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** Exchange a refresh token for new tokens (safe to call in parallel). */
export const refreshSession = createRefresher(callBackend);
