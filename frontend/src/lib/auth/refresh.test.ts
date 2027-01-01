import { describe, expect, it, vi } from "vitest";

import { jwt } from "@/test/jwt";

import { createRefresher, GRACE_MS, type RefreshResult } from "./refresh";

const tokens = {
  access_token: jwt(2_000_000_000),
  refresh_token: jwt(2_000_100_000),
};
const success: RefreshResult = { ok: true, tokens };
const rejected: RefreshResult = { ok: false, reason: "rejected" };

/** A backend call that finishes when we say so. */
function controllable() {
  const resolvers: Array<(result: RefreshResult) => void> = [];
  const call = vi.fn(
    () => new Promise<RefreshResult>((resolve) => resolvers.push(resolve)),
  );
  return {
    call,
    finish: (result: RefreshResult) => resolvers.shift()?.(result),
  };
}

describe("createRefresher", () => {
  it("shares one backend call between overlapping requests", async () => {
    const { call, finish } = controllable();
    const refresh = createRefresher(call);

    const all = [refresh("old"), refresh("old"), refresh("old")];
    finish(success);
    const results = await Promise.all(all);

    expect(call).toHaveBeenCalledTimes(1);
    expect(results).toEqual([success, success, success]);
  });

  it("passes the refresh token to the backend", async () => {
    const call = vi.fn(async () => success);

    await createRefresher(call)("the-token");

    expect(call).toHaveBeenCalledWith("the-token");
  });

  it("answers a late request that still carries the old token without calling again", async () => {
    let clock = 1_000;
    const call = vi.fn(async () => success);
    const refresh = createRefresher(call, { now: () => clock });

    await refresh("old");
    clock += GRACE_MS - 1;
    const late = await refresh("old");

    expect(call).toHaveBeenCalledTimes(1);
    expect(late).toEqual(success);
  });

  it("forgets after the grace period, so an old token is not honoured forever", async () => {
    let clock = 1_000;
    const call = vi.fn(async () => success);
    const refresh = createRefresher(call, { now: () => clock });

    await refresh("old");
    clock += GRACE_MS;
    await refresh("old");

    expect(call).toHaveBeenCalledTimes(2);
  });

  it("does not remember a refusal: the next attempt asks again", async () => {
    const call = vi.fn(async () => rejected);
    const refresh = createRefresher(call);

    expect(await refresh("old")).toEqual(rejected);
    expect(await refresh("old")).toEqual(rejected);

    expect(call).toHaveBeenCalledTimes(2);
  });

  it("does not remember 'could not find out' either", async () => {
    const unavailable: RefreshResult = { ok: false, reason: "unavailable" };
    const call = vi
      .fn()
      .mockResolvedValueOnce(unavailable)
      .mockResolvedValueOnce(success);
    const refresh = createRefresher(call);

    expect(await refresh("old")).toEqual(unavailable);
    expect(await refresh("old")).toEqual(success);
  });

  it("reports a crashing call as unavailable instead of throwing", async () => {
    const refresh = createRefresher(async () => {
      throw new Error("boom");
    });

    expect(await refresh("old")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("keeps different tokens apart", async () => {
    const call = vi.fn(async (token: string) =>
      token === "a" ? success : rejected,
    );
    const refresh = createRefresher(call);

    const [a, b] = await Promise.all([refresh("a"), refresh("b")]);

    expect(call).toHaveBeenCalledTimes(2);
    expect([a, b]).toEqual([success, rejected]);
  });

  it("is ready for another refresh once the call has finished", async () => {
    const { call, finish } = controllable();
    let clock = 0;
    const refresh = createRefresher(call, { now: () => clock });

    const first = refresh("old");
    finish(success);
    await first;
    clock += GRACE_MS;
    const second = refresh("old");
    finish(success);
    await second;

    expect(call).toHaveBeenCalledTimes(2);
  });
});
