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
| `pnpm test` | Unit tests (Vitest). |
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
