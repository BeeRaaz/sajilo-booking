import { vi } from "vitest";

/** An in-memory stand-in for the cookie jar that next/headers hands out. */
export class FakeCookieStore {
  readonly jar = new Map<
    string,
    { value: string; options?: Record<string, unknown> }
  >();

  get = (name: string) => {
    const entry = this.jar.get(name);
    return entry ? { name, value: entry.value } : undefined;
  };
  set = (name: string, value: string, options?: Record<string, unknown>) => {
    this.jar.set(name, { value, options });
  };
  delete = (name: string) => {
    this.jar.delete(name);
  };
}

export const cookieStore = new FakeCookieStore();

/** redirect() works by throwing; so does this, carrying the target. */
export class RedirectSignal extends Error {
  constructor(readonly to: string) {
    super(`NEXT_REDIRECT ${to}`);
  }
}

export const fakeRedirect = (to: string): never => {
  throw new RedirectSignal(to);
};

/** notFound() works by throwing too. */
export class NotFoundSignal extends Error {
  constructor() {
    super("NEXT_NOT_FOUND");
  }
}

export const fakeNotFound = (): never => {
  throw new NotFoundSignal();
};

/** What a call finished with: a redirect, a not-found page, or a value. */
export async function outcomeOf<T>(
  run: () => Promise<T>,
): Promise<{ returned?: T; redirectedTo?: string; notFound?: true }> {
  try {
    return { returned: await run() };
  } catch (error) {
    if (error instanceof RedirectSignal) return { redirectedTo: error.to };
    if (error instanceof NotFoundSignal) return { notFound: true };
    throw error;
  }
}

type Reply =
  { status?: number; body?: unknown; headers?: Record<string, string> } | Error;

/**
 * Replace fetch with a fake backend. `routes` maps "METHOD /path" to a reply;
 * every call is recorded so tests can check what was sent.
 */
export function fakeBackend(routes: Record<string, Reply>) {
  const calls: {
    method: string;
    path: string;
    search: string;
    body: unknown;
    authorization: string | null;
  }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      const url = new URL(input.url);
      const key = `${input.method} ${url.pathname}`;
      const text = await input.clone().text();

      calls.push({
        method: input.method,
        path: url.pathname,
        search: url.search,
        body: text ? JSON.parse(text) : undefined,
        authorization: input.headers.get("authorization"),
      });

      const reply = routes[key];
      if (!reply) throw new Error(`Unexpected backend call: ${key}`);
      if (reply instanceof Error) throw reply;

      const status = reply.status ?? 200;
      return new Response(
        status === 204 ? null : JSON.stringify(reply.body ?? {}),
        {
          status,
          headers: { "content-type": "application/json", ...reply.headers },
        },
      );
    }),
  );

  return calls;
}
