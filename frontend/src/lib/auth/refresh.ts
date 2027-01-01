import type { Tokens } from "./tokens";

export type RefreshResult =
  | { ok: true; tokens: Tokens }
  /** The backend said this refresh token is no good (expired, revoked, reused). */
  | { ok: false; reason: "rejected" }
  /** We could not find out: backend down, rate limited, timed out. */
  | { ok: false; reason: "unavailable" };

/** How long a finished refresh is remembered. See the note on createRefresher. */
export const GRACE_MS = 30_000;

/**
 * Exchanges a refresh token for new tokens, safely under parallel requests.
 *
 * The backend rotates refresh tokens: each works once. If it sees one used a
 * second time it assumes theft and logs the user out everywhere. But a single
 * page view often makes several requests at once (the page, prefetches), all
 * carrying the same cookie. So:
 *
 * 1. Requests that overlap share ONE call to the backend.
 * 2. For GRACE_MS after it finishes, late requests that still carry the old
 *    token (their browser has not received the new cookie yet) get the same
 *    answer instead of presenting a used token.
 *
 * Only successes are remembered, and only in this process's memory. The
 * trade-off: someone who stole the old token could use it through this app for
 * up to GRACE_MS after a legitimate refresh, without the backend noticing.
 */
export function createRefresher(
  call: (refreshToken: string) => Promise<RefreshResult>,
  options: { now?: () => number; graceMs?: number } = {},
) {
  const now = options.now ?? Date.now;
  const graceMs = options.graceMs ?? GRACE_MS;

  const inFlight = new Map<string, Promise<RefreshResult>>();
  const recent = new Map<string, { at: number; result: RefreshResult }>();

  function forgetOld() {
    const cutoff = now() - graceMs;
    for (const [token, entry] of recent) {
      if (entry.at <= cutoff) recent.delete(token);
    }
  }

  return function refresh(refreshToken: string): Promise<RefreshResult> {
    forgetOld();

    const remembered = recent.get(refreshToken);
    if (remembered) return Promise.resolve(remembered.result);

    const running = inFlight.get(refreshToken);
    if (running) return running;

    const started = call(refreshToken)
      .catch((): RefreshResult => ({ ok: false, reason: "unavailable" }))
      .then((result) => {
        if (result.ok) recent.set(refreshToken, { at: now(), result });
        return result;
      })
      .finally(() => inFlight.delete(refreshToken));

    inFlight.set(refreshToken, started);
    return started;
  };
}
