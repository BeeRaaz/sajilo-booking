# Sajilo Booking: frontend

Next.js 16 (App Router) with Tailwind CSS. This version of Next.js differs from older tutorials (for example, `middleware` is now called `proxy`). Read the guides in `node_modules/next/dist/docs/` before changing framework-level code.

## Setup

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open http://localhost:3000. The backend must be running (see the repo's main README) and must allow this origin: add `http://localhost:3000` to `CORS_ORIGINS` in `backend/.env`, for example `CORS_ORIGINS=["http://localhost:3000"]`.

## Environment variables

| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_API_URL` | Where a visitor's **browser** reaches the API. Baked into the JavaScript at build time, so it must be a public address and never a secret. Default `http://localhost:8000`. |
| `API_URL` | Where the **Next.js server** reaches the API. Only needed when it differs, for example inside Docker Compose (`http://backend:8000`). Never sent to browsers. |

Docker Compose sets both for you.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Development server. |
| `pnpm build` / `pnpm start` | Production build and server. |
| `pnpm lint` | ESLint. |
| `pnpm test` | Unit and component tests (Vitest). |
| `pnpm gen:api` | Regenerate the API types from the running backend. |

## Talking to the API

Everything that calls the backend goes through one typed client in `src/lib/api/`.

- **`schema.d.ts`** is generated from the backend's OpenAPI description. **Do not edit it by hand.** After changing a backend endpoint or schema, start the backend and run `pnpm gen:api`. The fields, paths and responses the frontend uses then follow the backend, and a renamed field stops compiling instead of failing in production. `OPENAPI_URL=path-or-url pnpm gen:api` reads from another location, such as a saved file.
- **`client.ts`** creates the client (`createApiClient`). Calls return `{ data, error, response }`; wrap a call in `unwrap(...)` to get the data, or a thrown `ApiError` instead.
- **`errors.ts`** turns any failure into an `ApiError` with a message that is safe to show, per-field messages for rejected forms (`fieldErrors`), a `retryAfter` for rate limits (429), and status `0` when the server could not be reached at all.
- **`server.ts`** (`serverApi`) is for Server Components, Server Actions and Route Handlers. It imports `server-only`, so importing it from browser code fails the build.
- **`browser.ts`** (`browserApi`) is for code running in the browser. It can only call public endpoints.

```ts
import { unwrap } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";

const shop = await unwrap(
  serverApi().GET("/public/businesses/{slug}", { params: { path: { slug } } }),
);
```

### Why two clients

The design, which the login pages will implement: owner features (anything behind a login) run on the Next.js server, so the access token can live in an `httpOnly` cookie that browser JavaScript can never read. Only the public booking flow calls the API straight from the browser. That also gives each visitor their own address for the API's rate limits.

## Authentication

Logging in stores two tokens in `httpOnly` cookies (`sb_access`, `sb_refresh`). Browser JavaScript can never read them, so a script injected into a page cannot steal a login. They are set and read only on the Next.js server, and each cookie lives exactly as long as its token.

| Piece | Where | What it does |
|---|---|---|
| Server Actions | `src/lib/auth/actions.ts` | `loginAction`, `signupAction`, `logoutAction`. They re-check all input (the browser is not trusted), call the API, and set or clear the cookies. |
| Proxy | `src/proxy.ts` | Refreshes an expired access token using the refresh token, and redirects: logged-out visitors away from `/dashboard`, logged-in ones away from `/login` and `/signup`. It only looks at cookies, so it is a convenience, **not** the security check. |
| Login check | `src/lib/auth/dal.ts` | `requireUser()` asks the API who the visitor is. **This is the real check.** |
| Forms | `src/components/auth/` | `react-hook-form` with a `zod` schema (`src/lib/auth/schemas.ts`, the same rules as the backend). |

### Protecting a page

Call `requireUser()` at the top of every page or layout that needs a logged-in visitor, and read data with the token from `readTokens()`. Do not rely on the proxy alone: layouts do not run again when moving between pages, and the proxy cannot tell whether a token has been revoked.

```tsx
export default async function Page() {
  const user = await requireUser(); // redirects to /login when logged out
  // ...
}
```

New owner pages go under `/dashboard`, which the proxy already covers. To protect another path, add it to `config.matcher` in `src/proxy.ts`.

### Refresh tokens are single-use

The backend rotates refresh tokens and treats a reused one as theft, ending every session of that user. A page view often makes several requests at once, all carrying the same cookie, so `src/lib/auth/refresh.ts` makes overlapping requests share **one** refresh call, and answers late ones (whose browser has not yet received the new cookie) for 30 seconds from memory. The trade-off is documented in that file.

### Good to know

- **Rate limits see the Next.js server.** Login, signup and refresh are called from the Next.js server, so the API's per-address rate limits count them all as one address. In development that is fine. Before going live, decide how real client addresses reach the API (forward `X-Forwarded-For` and set `TRUSTED_PROXY_COUNT` in the backend). Until then, 10 failed logins a minute from anyone locks login for everyone.
- **`Secure` cookies** are used in production builds (`NODE_ENV=production`). Browsers accept them on `http://localhost`, but not on other plain-http addresses.
- **`/session-expired`** is a route that clears cookies and shows the login page. It exists because a page cannot clear cookies while rendering, and sending a visitor with a revoked token straight to `/login` would bounce them back.

## The public booking page

Clients book at `/b/<slug>`. No login is involved, and the address is the one shown under each business's name in the dashboard.

| Piece | Where | What it does |
|---|---|---|
| Page | `src/app/b/[slug]/page.tsx` | Fetches the business and its active services on the server. An unknown slug is a real `404` (no `loading.tsx` here on purpose: streaming a loading state would send `200` before the lookup finished, a "soft 404"). |
| Booking widget | `src/components/booking/booking-flow.tsx` | Service, day, time, details, then a confirmation shown in place. Choosing an earlier step again clears what depended on it. |
| API calls | `src/lib/booking/api.ts` | Slots and the booking itself, called **from the browser** with `browserApi()`. |
| Dates | `src/lib/booking/dates.ts` | "Today" and the 60-day limit are worked out on the **business's** calendar, not the visitor's. |

### Good to know

- **Browser calls need CORS.** Because the widget calls the API directly, the backend must list the site's address in `CORS_ORIGINS` (for development, `["http://localhost:3000"]`). Without it, the page loads but the times never do. Calling directly also means each client has their own address for the API's rate limits.
- **The rate-limit message cannot say how long to wait yet.** The API sends `Retry-After`, but browsers hide it from scripts unless the backend lists it in `expose_headers` for its CORS settings. Until then the message says "try again later".
- **Nothing personal goes in the address.** The confirmation is only shown in the page, so reloading it returns to the start. There is no email yet (Phase 10), so the page tells the client that the business will confirm.
- **The page itself is fetched by the Next.js server**, so all page views count as one address for the API's public read limit (120 a minute). Fine for now; it belongs with forwarding real client addresses before going live (see Authentication above).

## Errors, loading and not-found pages

| Where | File | Shows |
|---|---|---|
| Any unknown address | `src/app/not-found.tsx` | "Page not found" (a real `404`) |
| Dashboard | `src/app/dashboard/{error,loading,not-found}.tsx` | A calm error with **Try again**, a "Loading…" line under the header, and "Not found" for ids that do not exist or are not yours |
| Booking page | `src/app/b/[slug]/{error,not-found}.tsx` | The same, for clients. No `loading.tsx` on purpose (see above) |
| Everything else | `src/app/error.tsx` | Login, signup, and any failure of the dashboard's own layout |
| The root layout itself | `src/app/global-error.tsx` | A last resort with its own `<html>` |

### Good to know

- **Use `retry`, not `reset`, in error pages.** In this version of Next.js, `retry()` fetches the page's data again; `reset()` only redraws what is already there, so after a failed request the same error comes straight back. The shared `ErrorView` component takes `retry`.
- **Error pages never show technical details.** The real error stays in the server logs.
- **Dashboard pages stream**, so a not-found there is still shown, but its HTTP status is `200` (with `noindex`). That is fine for private pages; it is why the public booking page avoids streaming.
- Dashboard pages are marked `noindex`.

## Testing

Two kinds of test, both run by `pnpm test` (and in CI):

| Kind | Files | Runs in |
|---|---|---|
| Logic: schemas, dates, API wrappers, Server Actions | `*.test.ts` | Node |
| Components: forms and the booking flow, with Testing Library | `*.test.tsx` | a simulated browser (jsdom) |

### Good to know

- **A component test opts in to the browser** with `// @vitest-environment jsdom` as its first line. Without it the file runs in Node and has no `document`.
- **Server Actions and the API layer are replaced by fakes** in component tests (`vi.mock`), so a component is tested on what it shows and what it asks for, not on the backend. The real actions have their own tests next to them.
- **Tests run in the `America/Los_Angeles` time zone** (set in `vitest.config.mts`), whatever the machine's. It is behind UTC and every business zone the tests use, so code that wrongly uses the local zone cannot pass by luck.
- **Query by role and label**, not by class or test id (`getByRole("button", { name: "Book this time" })`). It is how a visitor or a screen reader finds things, so it also catches missing labels.
- There is no end-to-end (browser) test in the repo yet.
