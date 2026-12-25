# PopBox Studio — Next.js Frontend

Production-oriented Next.js App Router frontend for a single-vendor anime merchandise and Ichiban Kuji storefront. The
app
renders the public storefront, customer accounts, guest order/ticket flows, and an authenticated admin UI while
consuming a separate
`/api/v1` backend for inventory, checkout, orders, and persistence.

For authentication details, see the [session policy](docs/auth-session-policy.md).

---

## Project Summary

PopBox Studio demonstrates frontend engineering for a real commerce surface:

- **SSR-first storefront** for homepage, listings, collections, product detail pages, legal/content pages, and
  SEO-critical
  routes.
- **Interactive client islands** for cart, wishlist, checkout handoff, search/autocomplete, drawers, admin CRUD, and
  Kuji
  ticket reveal.
- **Backend-owned commerce truth** for pricing, inventory, order state, Stripe Checkout, Kuji ticket allocation, and
  prize
  reveal results.
- **Cookie-backed guest order access** where a token bootstrap route forwards backend `Set-Cookie` headers and
  subsequent
  order/ticket reads rely on cookies.
- **Admin workflows** for products, variants, images, collections, tags, orders, legal content, shipping settings,
  and store banner settings.

Production serves [www.popboxstudio.com](https://www.popboxstudio.com/) on Cloudflare Workers Free with OpenNext. The
`workers.dev` hostname is a read-only preview. The Next.js frontend continues to use the existing Northflank API.

---

## Tech Stack

| Area               | Choices                                                                                            |
|--------------------|----------------------------------------------------------------------------------------------------|
| Framework          | Next.js App Router, React 19                                                                       |
| Language           | TypeScript                                                                                         |
| Styling            | Tailwind CSS v4, shadcn-style primitives, Radix UI, CVA, `tailwind-merge`                          |
| Server/client data | Axios, TanStack Query, centralized query/mutation configs                                          |
| Client state       | Zustand persisted cart and wishlist stores                                                         |
| Forms/validation   | React Hook Form, Zod, local validation helpers                                                     |
| Auth               | Supabase SSR sessions, customer/admin classification, and Bearer-authenticated backend APIs        |
| Payments           | Stripe Checkout handoff through backend API responses                                              |
| Observability      | Sentry, Cloudflare Workers Metrics, consent-gated Google Analytics 4 ecommerce events              |
| Testing            | Vitest, Testing Library, MSW, Playwright                                                           |

Runtime: Node.js **24.x**.

---

## Key Frontend Capabilities

**Customer storefront**

- Homepage, products, search, collections, product detail pages, cart, checkout success, about/contact/FAQ/legal pages.
- Standard and Kuji product display with inventory-aware UI.
- Standard variant selection, variant-aware cart persistence, a product wishlist, and variant-specific price and
  availability display.
- Customer sign-up/sign-in, Google sign-in, email confirmation, password recovery, profile, order history, and Kuji
  history.
- Canadian address entry with optional Google Places suggestions, backend address correction confirmation, and backend
  quotes for shipping, tax, and totals before Stripe handoff.
- Guest order detail and Kuji ticket pages protected by backend-issued cookie sessions.
- Kuji single-ticket and reveal-all flows with video overlay, waiting state, summary state, and backend-sourced prize
  data.

**Admin workflows**

- Supabase session gate for `/admin`.
- Product create/edit, variant inventory management, media upload/delete/reorder, Kuji prize management, collection/tag
  management and ordering.
- Order list/detail, status updates, shipment updates, refunds, resend confirmation action.
- Legal/FAQ editor, location-based shipping settings, and storefront banner settings.

**Quality and platform**

- `next/image` with Supabase storage remote patterns and fallback image states.
- Metadata helpers, canonical URLs, dynamic sitemap, robots rules, Product JSON-LD, FAQ JSON-LD, and homepage WebSite
  JSON-LD.
- Loading skeletons, empty/error states, toast feedback, guarded checkout interactions, and responsive layouts.

---

## Architecture Overview

| Layer                          | Responsibility                                                                                      |
|--------------------------------|-----------------------------------------------------------------------------------------------------|
| `app/(store)`                  | Public storefront routes, SEO metadata, guest order pages, Kuji ticket pages                        |
| `app/(admin)`                  | Authenticated admin routes and admin-only metadata/noindex behavior                                 |
| `app/(store)/account`          | Customer authentication, profile, order history, and Kuji history                                   |
| Server Components              | Default page/rendering layer for initial HTML and server-safe public API reads                      |
| Client Components              | Cart/wishlist state, React Query, forms, drawers, checkout handoff, admin CRUD, Kuji reveal         |
| `lib/api/public-storefront.ts` | Server-only Axios reads to the backend for storefront SSR/RSC use cases                             |
| `configs/api/*`                | Client query/mutation request definitions used by React Query hooks                                 |
| Backend API                    | Separate `/api/v1` service that owns validation, inventory, payments, order state, and Kuji results |

```mermaid
flowchart LR
    U[Users] --> N[Next.js Frontend]

    subgraph Frontend
        N --> S[Storefront]
        N --> A[Admin]
    end

    N --> API[Backend API /api/v1]

    subgraph External_Systems
        API --> STRIPE[Stripe Checkout]
        API --> SUPA[Supabase-backed data and auth]
        API --> EMAIL[Email service]
    end
```

---

## Core Flows

**Checkout and guest order access**

```mermaid
flowchart TD
    A[Cart includes productId, variant ID, and quantity] --> Q[Collect contact details and Canadian address]
    Q --> R[Backend validates address and quotes shipping and tax]
    R --> B[Backend revalidates and creates Stripe Checkout session]
    B --> C[Frontend validates Stripe Checkout URL]
    C --> D[Browser redirects to Stripe]
    D --> E[Success page confirms session through API]
    E --> G[Order and ticket pages read backend state with cookie]
    L[Signed guest link from email] --> F[Guest token bootstrap route forwards backend Set-Cookie]
    F --> G
```

The success page waits for backend webhook finalization before presenting a paid order. Signed-in checkout uses customer
Bearer authentication; the backend owns order linkage and payment state.

**Ichiban Kuji reveal**

```mermaid
flowchart TD
    A[User opens ticket page] --> B[Frontend loads ticket view from API]
    B --> C{Ticket revealed?}
    C -->|No| D[Render masked ticket card]
    C -->|Yes| E[Render prize details from ticket.prize]
    D --> F[Reveal single or reveal all mutation]
    F --> G[Backend returns revealed prize state]
    G --> H[Overlay shows result or summary]
```

**Admin to storefront**

```mermaid
flowchart TD
    A[Admin edits catalog, media, Kuji prizes, or settings] --> B[Admin API validates and persists]
    B --> C[React Query invalidates admin cache]
    B --> D[Storefront reads latest public API data]
    D --> E[SSR and client UI reflect updated state]
```

---

## Local Setup

Requirements: Node.js 24.x, pnpm 10.30.2, Docker, and the sibling backend repo (`../popbox-studio-node`).

Local development never touches production: the storefront talks to the local backend, which runs against a local
Supabase stack seeded with a read-only snapshot of the production catalog (see the backend README, "Local Setup").

```bash
# Backend, once per machine (then `pnpm db:reset` whenever you want fresh data)
pnpm --dir ../popbox-studio-node db:start
pnpm --dir ../popbox-studio-node db:reset
pnpm --dir ../popbox-studio-node dev      # API on :3000

# Storefront
cp .env.example .env                      # local defaults
pnpm install
pnpm dev
```

Dev server: [http://localhost:3001](http://localhost:3001). Sign in as `admin@example.com` / `popbox-local-admin` or
`customer@example.com` / `popbox-local-customer`. Auth emails (sign-up confirmation, password reset, magic links) land in
Mailpit at [http://127.0.0.1:54324](http://127.0.0.1:54324). Google sign-in is not configured locally.

`next dev` refuses to start when `NEXT_PUBLIC_API_BASE_URL` or `NEXT_PUBLIC_SUPABASE_URL` is not localhost, or when the
Stripe publishable key is a live key. Set `ALLOW_REMOTE_SERVICES=1` only if you mean it. Production values live in the
Cloudflare Workers Builds variables, not in local env files.

For production-style local runs:

```bash
pnpm build
pnpm start --port 3001
```

`pnpm start` without a port argument uses Next.js's default port 3000, which conflicts with the local backend.

---

## Environment Variables

Use `.env` locally, copied from `.env.example` (local-stack defaults).

| Variable                               | Purpose                                                                                                                       |
|----------------------------------------|-------------------------------------------------------------------------------------------------------------------------------|
| `NEXT_PUBLIC_API_BASE_URL`             | Backend origin for `/api/v1`; required in production, defaults to `http://localhost:3000` in dev                              |
| `NEXT_PUBLIC_SITE_URL`                 | Canonical site URL for metadata and absolute URLs                                                                             |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`   | Stripe publishable key                                                                                                        |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID`         | Public Google OAuth web client ID used by Google Identity Services                                                            |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`      | Optional browser key for Google Places address suggestions; restrict it to authorized site origins and the required Maps APIs |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID`        | Optional GA4 measurement ID; analytics loads after consent on the storefront                                                  |
| `NEXT_PUBLIC_GA_DEBUG`                 | Set to `true` to enable GA4 in non-production environments and DebugView                                                      |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL                                                                                                          |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key used by browser and SSR auth clients                                                                 |
| `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET`  | Public product-image bucket; defaults to `product-images`                                                                     |
| `NEXT_PUBLIC_IS_SITE_OPEN`             | Set to `false` for maintenance-style storefront gating                                                                        |
| `NEXT_PUBLIC_SENTRY_DSN`               | Public DSN for browser and server error reporting                                                                             |
| `STOREFRONT_PROXY_SECRET`              | Private value shared with the backend so its rate limits count per shopper; a Worker secret in production                     |

Set `NEXT_PUBLIC_SITE_URL` to `https://www.popboxstudio.com` in the Cloudflare production build and runtime settings.
Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in Cloudflare Workers Builds. A fresh production build on `main` embeds the ID
in the browser assets and fails when the ID is missing or has the wrong format.

Customer authentication also requires Supabase email confirmation, password recovery, and (when enabled) the Google
provider. `NEXT_PUBLIC_GOOGLE_CLIENT_ID` must be the same web client ID configured on the Supabase Google provider;
never expose its client secret. Add `http://localhost:3001`, `https://popboxstudio.com`, and
`https://www.popboxstudio.com` as Authorized JavaScript origins on that Google OAuth web client. Keep
`http://localhost:3001/auth/callback` plus the production `/auth/callback` URL allowlisted in Supabase Auth for email
confirmation and password recovery. The branded auth email buttons (rendered in the backend repo) open
`{{ .SiteURL }}/auth/confirm`, which verifies the token hash with `verifyOtp` after one click, so the Supabase Site URL
must be the storefront origin (`https://www.popboxstudio.com`).
Configure a production SMTP provider before relying on confirmation and recovery email volume.

Google Places suggestions are optional. The backend separately needs its private `GOOGLE_ADDRESS_VALIDATION_API_KEY`
to validate checkout addresses. Keep service-role keys, Stripe secret keys, and private address-validation credentials
out
of `NEXT_PUBLIC_*` variables.

---

## Quality Checks

| Command                  | Purpose                                                                    |
|--------------------------|----------------------------------------------------------------------------|
| `pnpm test`              | Vitest unit/component tests                                                |
| `pnpm test:e2e`          | Playwright desktop/mobile browser flows and visual checks                  |
| `pnpm test:e2e:update`   | Regenerate Playwright visual snapshots after reviewing intended UI changes |
| `pnpm build`             | Production Next.js build                                                   |
| `pnpm exec tsc --noEmit` | TypeScript typecheck                                                       |
| `pnpm check`             | Repo quality command: lint with fixes, tests, and build                    |
| `pnpm check:ci`          | Run `pnpm check` with a local API fixture for deterministic prerendering   |

Note: `pnpm lint` is configured as `eslint . --fix`, so inspect diffs after running `pnpm check`.

Before the first browser test run, install Chromium with `pnpm exec playwright install chromium`. Playwright starts a
separate Next.js dev build in `.next-playwright`; use a free port (default 3001, override with `PLAYWRIGHT_PORT`) to
avoid
reusing a normal dev server. Browser tests run separately from `pnpm check`. CI runs `pnpm check:ci` on Node.js 24.
The CI fixture supplies empty homepage, collection, tag, product, and FAQ responses without contacting
the deployed backend. Its build output is for validation only; deployment builds use the real backend.

## Cloudflare deployment

Cloudflare Workers Builds deploys pushes to `main` automatically. Use `pnpm check:ci` to verify a change before merge.

Run `pnpm build:cloudflare` to build OpenNext and `pnpm preview:cloudflare` to start the local Workers runtime. Use local
fixtures or a separate test backend for authenticated and checkout validation. Set the public build variables before
building. For local runtime overrides, use an ignored `.dev.vars` file and set
`CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false` to exclude other dotenv settings. `POPBOX_PREVIEW_READ_ONLY=true` enables
the preview request restrictions on localhost. The restrictions apply automatically on `workers.dev`.

The [migration runbook](docs/production-reliability.md#cloudflare-workers-migration) covers production deployment,
environment setup, DNS, Free-tier limits, monitoring, and rollback.

---

## Folder Structure

```text
app/                 # App Router route groups, layouts, metadata, loading/error boundaries
components/          # UI primitives, storefront, admin, cart, wishlist, Kuji components
configs/             # Public env and API query/mutation configs
hooks/               # React Query wrappers, Zustand stores, checkout/search/mobile hooks
interfaces/          # Shared TypeScript contracts for API payloads
lib/                 # Server-safe API reads, SEO helpers, filters, Sentry, Supabase client
tests/               # Vitest, Testing Library, MSW-backed coverage
public/              # Static images/video used by storefront and Kuji reveal UI
```

---

## Documentation

- [Authentication session policy](docs/auth-session-policy.md) documents customer/admin session handling and hosted auth
  configuration.
- Backend behavior is described only where the frontend integrates with it; the backend repository remains the source of
  truth for persistence, inventory, payment, email, and webhook implementation details.
