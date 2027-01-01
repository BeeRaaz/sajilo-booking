/** An unsigned, JWT-shaped token expiring at `exp` (seconds since 1970). */
export function jwt(exp: number | undefined, extra: object = {}): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");

  return `${encode({ alg: "none" })}.${encode(exp === undefined ? extra : { exp, ...extra })}.sig`;
}

export const now = () => Math.floor(Date.now() / 1000);

/** A token good for `seconds` from now. */
export const validFor = (seconds: number, extra: object = {}) =>
  jwt(now() + seconds, extra);
