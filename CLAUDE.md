# CLAUDE.md — PopBox Studio frontend (`popbox-studio-next`)

@AGENTS.md

The repo rules above (AGENTS.md) still apply in full. This file adds what you need to work across **both** PopBox Studio repos in one go.

## The two repos

| Repo | Path | Role |
| --- | --- | --- |
| Frontend (this repo) | `/Users/louischan/WebstormProjects/popbox-studio-next` | Next.js 16 App Router storefront + admin, React 19, Tailwind v4, Axios + TanStack Query, Zustand cart/wishlist |
| Backend | `/Users/louischan/WebstormProjects/popbox-studio-node` (`../popbox-studio-node`) | Express 5 REST API: source of truth for pricing, inventory, checkout, Stripe, orders, kuji |

- A feature or bug fix that needs a new or changed API field **starts in the backend** (schema, service, `openapi.yml`, tests) and ends here (interfaces, API configs, UI, tests). Do both in the same task. You don't need to ask for permission to open or edit the sibling repo.
- Before editing the backend, read `../popbox-studio-node/AGENTS.md`: backend-only, migration-based schema changes, integer cents, webhook-driven payment.
- Keep the AGENTS.md boundaries: the frontend mirrors validation only for instant UX feedback. Business rules stay in the backend, and the backend always validates again.
- If the sibling folder isn't accessible in the session, ask for it to be added: in the desktop app grant folder access; in the CLI use `claude --add-dir ../popbox-studio-node`.

## Where things live

- HTTP: `api/http-client.ts` (browser Axios instance, same-origin `/api/...`) and `api/interceptors.ts`. `next.config.ts` rewrites `/api/:path*` to `NEXT_PUBLIC_API_BASE_URL` (resolved in `configs/public-env.ts`). Never use raw `fetch`.
- Request definitions: `configs/api/query-config.ts` (`QueryConfigs`) and `configs/api/mutation-config.ts` (`MutationConfigs`). The hooks are `hooks/use-customize-query.ts` and `hooks/use-customize-mutation.ts`. Server-side data access lives in `lib/api/*` (`public-storefront.ts`, `account-server.ts`, `admin-client.ts`, `customer-client.ts`, and `server-client.ts` and `proxy-admin-request.ts`, which they share).
- Store data cache: `cachePublicRead` in `lib/api/public-storefront.ts`. Pages may show a saved copy, so the product page reads live stock and prices with `hooks/use-live-product.ts`. `api/interceptors.ts` clears the copies after an admin save (`app/api/v1/admin/storefront-cache`); a new admin path that changes store data must match its `STOREFRONT_DATA_PATH`.
- Collection, character, series and brand pages all live at `/collections/[slug]`. `lib/api/public-collection-pages.ts` finds the collection first, then a tag (`lib/tag-types.ts`). A tag page is linked and indexed only with 2 or more products.
- Page warm-up: `.github/workflows/warm-store.yml` runs `scripts/warm-store.mjs` after each deploy, daily, and by hand (`gh workflow run warm-store.yml`). It opens every sitemap page once, one at a time, so shoppers get saved copies.
- IndexNow: `.github/workflows/indexnow.yml` runs `scripts/indexnow.mjs` daily and tells search engines which product pages changed (`--dry-run` lists them without sending).
- API types: `interfaces/*`. The envelope is `IBaseApiResponse` in `interfaces/api-response.ts`:
  - Success: `{ code, success, message, data }`.
  - Error: `{ code, success: false, message, errors }`, where `errors.code` is the machine code.
- API error helpers: `utils/api-errors.ts` (`getApiErrorCode`, checkout/address/account error message maps).
- Forms: React Hook Form + Zod + `zodResolver`. Field UI comes from `components/ui/field.tsx` (`Field`, `FieldLabel`, `FieldError`) and `components/ui/input.tsx`. Invalid inputs use `aria-invalid` plus the `invalidControlClassName` pattern in the checkout panel.
- Cart/wishlist state: Zustand stores in `hooks/use-cart.ts` and friends (client-owned, persisted).
- Checkout UI: `components/cart/cart-checkout-panel.tsx` (form, auto-quote, address confirmation, submit). Request building and validation: `utils/checkout.ts`. Session start: `hooks/use-start-checkout.ts`.

## API contract (shared with the backend)

- Public `/api/v1/...`; customer routes send the Supabase Bearer token; admin `/api/v1/admin/...`.
- Backend body validation errors:
  - Most routes return 400 with `errors = z.treeifyError(...)`.
  - Routes registered with a code (e.g. `POST /checkout/quote`) return `errors = { code: 'CHECKOUT_QUOTE_INVALID', fieldErrors: <tree> }`.
  - Field messages live at `…properties.<field>.errors[]`.
- Money is integer cents in CAD. Format only for display.
- The backend's `openapi.yml` is the written contract. Check it when you add a call.

## Rules duplicated from the backend (keep in sync)

When either side changes one of these, update the other in the same task:

| Rule | Frontend | Backend |
| --- | --- | --- |
| Checkout request body | `utils/checkout.ts` (`checkoutRequestSchema`, `buildCheckoutRequest`), `components/cart/cart-checkout-panel.tsx` (`checkoutFormSchema`), `interfaces/checkout.ts` | `src/schemas/checkout.ts` |
| Canadian phone: required at checkout, optional but validated on the account profile, sent as E.164 `+1XXXXXXXXXX`, Canadian area-code list | `utils/phone.ts`, used by the checkout panel and `components/account/profile-form.tsx` | `src/utils/phone.ts`, used by `src/schemas/checkout.ts` and `src/schemas/account.ts` |
| Provinces / postal codes | `utils/checkout.ts` (`CANADIAN_PROVINCES`) | `src/services/checkout/address.ts`, `src/services/tax/canada.ts` |
| Visit source ("Came from" in admin): sent with `POST /checkout/session` only after analytics consent, each value ≤ 100 characters | `lib/visit-source.ts`, `hooks/use-start-checkout.ts` | `src/schemas/checkout.ts` (an invalid value is dropped, never rejected) |
| Limits: max 50 lines, 20 per item, order note ≤ 200 | `utils/checkout.ts`, checkout panel | `src/constants/checkout.ts`, `src/schemas/checkout.ts` |
| Search query: 3–100 characters after trimming; autocomplete returns ≤ 5 suggestions and no count | `utils/search.ts`, used by the header search panel, `/search` and `/search/results` | `src/constants/search.ts`, `src/schemas/search.ts` |
| Email alerts: request body, `EMAIL_ALERTS_UNAVAILABLE`, `EMAIL_ALERT_LINK_INVALID`. The sign-up forms show only while the backend has `BUSINESS_MAILING_ADDRESS` set | `interfaces/email-alerts.ts`, `components/storefront/email-signup-form.tsx`, `email-alert-link.tsx` | `src/schemas/email-alerts.ts`, `src/services/email-alerts/` |
| Error codes (`ADDRESS_*`, `CHECKOUT_*`, `AUTH_*`, `PRODUCT_VARIANT_*`) | `utils/api-errors.ts` | `src/services/**` |
| Admin sign-in lasts 12 hours, counted from the sign-in and not the last token refresh | `lib/auth/session-policy.ts` | `src/middleware/admin-auth.ts` |
| Admin prices: at least 1 cent, never blank | `utils/admin.ts` (`parseRequiredPriceToCents`) | `src/schemas/admin.ts` |
| Admin text lengths (names, SKUs, prize codes, tracking details, FAQ category) | `utils/admin.ts` (`ADMIN_TEXT_LIMITS`) | `src/schemas/admin.ts`, `src/schemas/legal.ts`, checked against `src/db/schema.ts` |
| Admin stock and prize edits send the number the admin started from (`expectedOnHand`, `expectedRemainingQuantity`); a 409 (`PRODUCT_VARIANT_STOCK_CHANGED`, `KUJI_PRIZE_QUANTITY_CHANGED`) returns the current one | `components/admin/product/product-variants-form.tsx`, `kuji-prize-form-utils.ts` | `src/services/admin/product-variants.ts`, `src/services/admin/index.ts` |
| Product card image: a kuji skips its campaign banner. Admin lists get it as `primaryImage` | `utils/product-images.ts` | `src/utils/product-image.ts` |
| Home Featured: 10 in the banner carousel, the next 4 in the grid (14 in all) | `components/home/storefront-home.tsx` | `src/constants/pagination.ts` (`FEATURED_HOMEPAGE_LIMIT`) |
| Tracking links: `http(s)://` only | `utils/admin-order.ts` | `src/schemas/admin.ts` |

## Checkout flow (most common cross-repo work)

1. Once `buildCheckoutRequest` succeeds, the panel auto-requests `POST /api/v1/checkout/quote`, debounced 400 ms. The quote key is the JSON request, so any field in the request triggers a re-quote when it changes. Normalize values (e.g. phone to E.164) before they go into the request so cosmetic edits don't re-quote.
2. Quote and session share one backend schema. A field the backend requires must also be required in `checkoutRequestSchema`, or the quote fires and fails with 400.
3. On submit, `POST /api/v1/checkout/session` (with `Idempotency-Key`, `checkoutDraftId`, `addressProof`) returns a Stripe URL, and the browser redirects to `checkout.stripe.com` only. Payment success comes from the backend (webhook), never from the frontend.
4. The key stays in `sessionStorage` after the redirect (`hooks/use-start-checkout.ts`), so coming back with the same order reopens the same Stripe page. A changed order first releases the old key with `POST /api/v1/checkout/session/release`. The confirmation page forgets the key.

## Commands

- `pnpm check`: `eslint . --fix`, `vitest run`, `next build`. **Must be clean, with no warnings.** Note that `lint` auto-fixes, so review the diff afterwards.
- `pnpm test`: Vitest + Testing Library + MSW (jsdom). Checkout coverage is in `tests/components/cart-checkout-panel.test.tsx` and `tests/utils/checkout.test.ts`.
- `pnpm test:e2e`: Playwright, with mocked services in `tests/e2e/fixtures/mock-services.ts`. Checkout e2e is in `tests/e2e/checkout-auth.spec.ts`. Visual baselines are in `tests/e2e/visual.spec.ts-snapshots`.
- Local stack: dev never touches production. Start the backend's Docker stack first with `pnpm --dir ../popbox-studio-node db:start` (and `db:reset` for fresh seed data: prod catalog snapshot, synthetic orders). Studio :54323, Mailpit :54324 (auth emails). Logins: `admin@example.com` / `popbox-local-admin`, `customer@example.com` / `popbox-local-customer`.
- Dev servers (`.claude/launch.json`; use the preview tools, not Bash):
  - `api-local`: the backend on :3000, against the local stack. Start it first.
  - `web`: `pnpm dev` on :3001 against `http://localhost:3000` and local Supabase (`.env`).
- `next dev` refuses non-localhost API/Supabase URLs and live Stripe keys (`next.config.ts`); `ALLOW_REMOTE_SERVICES=1` overrides it on purpose. Never point local env files at production.
- Deploys go to Cloudflare Workers via OpenNext (`build:cloudflare`, `deploy:cloudflare`). Never deploy unless asked.

## UI conventions worth knowing

- Store design: premium and restrained (see AGENTS.md "UI and product rules"). Admin styling notes are in `DESIGN.md`. Check every change on mobile (390 px) and desktop.
- Required fields have plain labels; optional ones say "(optional)" in the label, e.g. `Apartment, suite, etc. (optional)`.
- Tests select fields by label text (`getByLabelText('Phone')`), so a label change means updating the tests.

## Finishing a task

- Run `pnpm check` in **every repo you touched**. For backend contract changes, also run the backend's `pnpm check`.
- Commit only when asked. Never commit to the other repo as part of this one. Give **one suggested commit message per repo** at the end (AGENTS.md requires it).
- Check `git status` before starting. Leave uncommitted changes that aren't yours alone.
