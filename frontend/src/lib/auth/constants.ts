export const ACCESS_COOKIE = "sb_access";
export const REFRESH_COOKIE = "sb_refresh";

/** Refresh a little early, so a request never starts with a token about to die. */
export const REFRESH_MARGIN_SECONDS = 30;

/** Where people land after logging in, unless they were sent here from a page. */
export const DEFAULT_AFTER_LOGIN = "/dashboard";

export const LOGIN_PATH = "/login";
export const SIGNUP_PATH = "/signup";
