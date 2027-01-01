import { REFRESH_MARGIN_SECONDS } from "./constants";
import { secondsLeft } from "./tokens";

/**
 * - valid: the access token is good for a while yet.
 * - needs-refresh: no usable access token, but a refresh token to get one with.
 * - none: not logged in.
 */
export type SessionState = "valid" | "needs-refresh" | "none";

export function sessionState(input: {
  accessToken?: string;
  refreshToken?: string;
  nowSeconds: number;
}): SessionState {
  const left = input.accessToken
    ? secondsLeft(input.accessToken, input.nowSeconds)
    : null;

  if (left !== null && left > REFRESH_MARGIN_SECONDS) return "valid";
  return input.refreshToken ? "needs-refresh" : "none";
}
