# frontend-flare

Boilerplate for building Next.js applications with [`@zuzjs/ui`](https://github.com/zuzpk/zuzjs-ui) and [`@zuzjs/flare`](https://github.com/zuzpk/zuzflare-ts) — the Zuz realtime auth and data layer.

This app lives inside the `@zuz-js` monorepo and consumes workspace packages directly.

## Stack

- **Next.js 16** (App Router with `src/proxy.ts` SSR session & CSRF protection)
- **@zuzjs/ui** — component library
- **@zuzjs/flare** — realtime client (WebSocket/Flare protocol)
- **@zuzjs/flare-admin** — server-side admin utilities for Flare
- **@zuzjs/store** — global state management
- **@zuzjs/hooks** — shared React hooks
- **@zuzjs/core** — shared utilities and types
- **SCSS** — theming via `src/app/css/`

## Getting Started

Install dependencies from the monorepo root:

```bash
pnpm install
```

Copy `.env.example` to `.env.local` and fill in your Flare credentials, then start the dev server:

```bash
pnpm dev
```

This runs two processes concurrently:
- `zuzjs watch` — watches and rebuilds `@zuzjs/ui` component styles
- `next dev -p 3000 --webpack` — Next.js dev server on port 3000 (outputs to `.next.dev`)

## Environment

Copy `.env.example` to `.env.local` and configure:

| Variable | Scope | Description |
|---|---|---|
| `NEXT_PUBLIC_APP_ORIGIN` | Public | Public origin URL (falls back to `VERCEL_URL` or `APP_URL` in `src/config.ts`) |
| `NEXT_PUBLIC_FLARE_APP_ID` | Public | Flare application ID |
| `NEXT_PUBLIC_FLARE_API_KEY` | Public | Flare client API key |
| `NEXT_PUBLIC_FLARE_SERVER_URL` | Public | Public Flare server endpoint |
| `FLARE_INTERNAL_SERVER_URL` | Server | Internal Flare server endpoint (defaults to `NEXT_PUBLIC_FLARE_SERVER_URL`) |
| `FLARE_ADMIN_KEY` | Server | Admin key used by `@zuzjs/flare-admin` to issue WebSocket tickets |
| `FLARE_INTERNAL_USER_TOKEN` | Server | Optional internal token for server-side Flare calls |

## Project Structure

```
src/
  app/
    (auth)/            # Routes requiring authentication (e.g. /hub)
    (guest)/           # Public & auth-flow routes (/, /u/signin, /u/signup, /u/verify, /u/recover)
    api/               # Next.js route handlers (auth helpers, flare proxy, CSRF, tickets)
    css/               # Global SCSS theme files
    providers/         # Theme and session providers
  config.ts            # App-level config (URLs, constants)
  flare-config.ts      # Client-safe Flare config
  flare.ts             # Flare client initialization
  proxy.ts             # Next.js 16 proxy for SSR CSRF bootstrap & route protection
  store.ts             # Global store definitions
  routes.ts            # Private/public/shared route definitions
  types.ts             # Shared TypeScript types
```

## Building

```bash
pnpm build
pnpm start
```

Production builds output to `.next.build` (configurable via `NEXT_DIST_DIR`).

## Linting

```bash
pnpm lint
```
