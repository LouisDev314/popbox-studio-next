# Production reliability release and measurement

Use [Deployment and environment](#deployment-and-environment) for current release
settings and [Renderer updates and rollback](#renderer-updates-and-rollback) for
application recovery. The November 16 release checkpoint and Vercel readings
below are pre-migration evidence.

## Behavior and freshness

- Collections and tags use Next's persistent data cache, with a 300-second
  revalidation interval. React memoization still deduplicates reads within a render.
- Successful collection reordering immediately expires the collections tag and
  preserves the existing layout invalidation. Other taxonomy mutations propagate
  through the TTL; direct backend writes do not invalidate the frontend cache.
- Product detail and listings are cached for a minute; recommendations, listing
  filters, shipping settings and policies for five (`cachePublicRead`). An older copy
  is shown at once and refreshed in the background, for up to 24 hours. The product
  page then loads live stock and prices in the browser (`useLiveProduct`).
- Only listings the store links to are cached: everything, one collection or one tag.
- An admin save to products, collections, tags, policies or settings clears these
  copies through `POST /api/v1/admin/storefront-cache`.
- A deploy also clears them. The "Warm store pages" workflow opens every page again
  after each deploy and once a day.
- Checkout, search and private account/order data are never cached. The existing
  five-minute homepage snapshot remains.
- Because the server header consumes cached collections, otherwise-static store
  pages also inherit a five-minute revalidation interval. Check their regeneration
  CPU after release; data caching is not a guarantee of lower total compute.
- Cache revalidation can retain a last successful value during an origin outage.
  No error-derived empty taxonomy or incomplete sitemap is stored as successful data.
- Sitemap entries are cached for an hour. Traversal has a five-second Axios timeout
  per request, a 30-second cancellation deadline, a 50-page limit and repeated-cursor
  detection. A cold failure returns core URLs; a failed refresh keeps the last
  complete sitemap.
- Homepage regeneration failures reject, preserving Next ISR's last successful
  snapshot. A cold error has retry/browse actions through the store error boundary.
- Anonymous requests without Supabase Auth cookies bypass SDK processing. Signed-in
  visitors still refresh sessions, and admin requests always verify claims. Refreshed
  `Set-Cookie` and private/no-store headers must never be removed to increase hits.

## Historical pre-migration release prerequisites

1. Use Node 24 and pnpm 10.30.2 (`corepack pnpm`). Run `corepack pnpm check` and
   `corepack pnpm exec tsc --noEmit --incremental false`.
2. Run `corepack pnpm test:production`. It runs the required checks/build against a
   local fake backend, starts a production server, and waits through the actual
   five-minute homepage expiry. Intentional failures have runtime Sentry disabled.
   The build embeds the fixture origin, so **never deploy this test build**. Make a
   new build in the intended deployment environment.
3. Run the relevant browser regressions, including `compatibility.spec.ts` under
   desktop, mobile and `webkit-compatibility`. Install WebKit with the repository's
   Playwright version if needed. The compatibility test removes `toSorted` before
   application startup and checks prize sorting and interaction.
4. On Vercel production, configure `SENTRY_ORG`, `SENTRY_PROJECT` and
   `SENTRY_AUTH_TOKEN` for the build, storing the token as a Secret. Vercel supplies
   environment variables to both builds and runtime; this is not a build-only
   storage boundary. Never expose the token through `NEXT_PUBLIC_`, paste it into
   logs or commit it. `VERCEL_GIT_COMMIT_SHA` supplies the release; `SENTRY_RELEASE`
   is the fallback for deployments without Git metadata. Production builds fail
   when required upload configuration or release identity is missing. Explicit
   `SENTRY_ENABLE_BUILD=false` remains an operational opt-out, not the production
   default. No dashboard configuration was changed by this patch.
5. Verify the deployed chunk has a matching source map/Debug ID and that a controlled
   test event identifies its release and original source. A different CI build's
   uploaded maps do not establish mapping for the Vercel build.
6. Release the separate backend patch only after verifying the host restarts failed
   processes and considers a DB-gated startup unready. Backend startup now retries
   a transient warmup once and exits after exhaustion rather than exposing HTTP
   without reservation cleanup jobs. Verify cleanup succeeds after restart.

The backend patch also initializes Sentry before HTTP/database imports, measures
product lookup/relation operations and existing advisory-connection acquisition,
and omits inapplicable public product relations. Query spans include total client
elapsed time; they must not be described as isolated database execution or pool wait.
Webhook locks, transaction retries, pool sizes, rate limits and schema are unchanged.

## Local verification record — November 16, 2026

- Frontend `pnpm check`: lint, 753 tests across 126 files, and production build passed.
  Separate TypeScript checking also passed.
- Backend `pnpm check`: lint, 489 tests across 46 files, and build passed under
  Node 24/pnpm 10.30.2. Coverage includes webhook, inventory, reservation and Kuji
  regression suites as well as the new startup/relation checks.
- The local production-server test passed taxonomy reuse and invalidation, uncached
  price/stock changes, sitemap reuse, recovery after a taxonomy outage, and retention
  of the successful homepage after the real 300-second ISR interval and an origin
  failure. These checks used fixture services, not production data.
- Across the targeted browser runs, 33 tests passed; two desktop-only keyboard tests
  were intentionally skipped in the mobile project. Coverage included account/admin
  authentication, checkout entry, collection/Featured ordering, variant cart lines,
  and Kuji interaction with `toSorted` removed in Chromium and WebKit. Existing tests
  were corrected to click visible variant labels and await keyboard drag states.
- No deployment, billing change, firewall change or production data mutation was
  performed. Production source-map attribution and resource improvement remain
  release verification steps, not claims established by local tests.

## Historical pre-migration smoke checklist

- Confirm the intended SHA, domain and environment before release.
- Check anonymous and signed-in browsing, collection URL filters/sorting, mobile and
  desktop navigation, real 404s, structured data and public image delivery.
- Verify expired/chunked sessions refresh safely and admin requests remain protected.
- Check a pending/failed checkout lookup never claims successful payment. Preserve
  backend confirmation, finalized-only cart cleanup and guest access cookies.
- Use approved test data for payment/inventory smoke tests. Do not manufacture live
  orders, payments, Kuji draws or database writes as a deployment health probe.

## Historical pre-migration measurements

The November 16 audit observed about 3h38m of the 4h Hobby CPU allowance, roughly
2.8K/5K image transformations, 106K function invocations and 17.8GB-hours memory.
Recent CPU leaders were product details and homepage regeneration. Keep the
dashboard time range, environment and deployment attached to each comparison.

Record measurements before release, then after 6h, 24h, 72h and 7 days:

| Measurement | Compare |
| --- | --- |
| Fluid CPU | Absolute rolling usage and CPU per 1,000 comparable invocations, by route |
| Cache behavior | HIT/STALE/MISS/BYPASS, cold starts, homepage and static-page regeneration |
| Backend traffic | Collections/tags calls, shipping calls on visits that never open the cart |
| Error frequency | NEXT-J/B/G/H and NODE-Y by release, route, browser and relevant traffic |
| Latency | Same transaction grouping and p95 window; record sampling and sample counts |
| Images | Transformations, widths, formats and quality; compare actual display width/DPR |

The audit's 14-day sampled p95 values were 7.85s for `GET /products/[slug]`, 1.28s
for homepage, 943ms for backend home and 498ms for backend collections. Do not
subtract percentiles to estimate network latency or equate elapsed I/O with active CPU.

Use existing usage notifications and an operator-reviewed 95% CPU escalation.
Any actual pause notice requires immediate operator action. Current Vercel terms
restrict Hobby to personal/non-commercial use, so a commercial storefront should
have an approved suitable plan. Plan/billing changes and automatic spend-triggered
pausing require a separate decision; this patch does not apply them.

## Remaining evidence gates

- NEXT-B: the latest inspected rejection targeted `head > link`. New events attach
  only resource origin/path, rel/as and online state. Query/hash and credentials are
  omitted. Capture the failed resource/status before choosing an asset-skew/network
  fix. Do not suppress it or add automatic reload loops.
- NEXT-G: sampled public JSON-LD is valid. Its inline Safari frame has no confirmed
  application/extension/third-party attribution. Keep it captured; reproduce in clean
  Safari/WebKit with isolated scripts before changing markup or filtering noise.
- NEXT-H: historical SSR collections requests received backend 429s; current headers
  confirm a 300-request/300-second policy. Correlate future request IDs, safe response
  headers and backend logs before changing limiter identity or thresholds. Never
  trust arbitrary forwarded-IP headers or exempt unauthenticated marker headers.
- NODE-Y: one historical September DNS event, with no recent recurrence established.
  Recognize temporary DNS failures in existing bounded read retries; never replay
  checkout, payment, inventory or Kuji transactions automatically.
- Keep product caching, global metadata-streaming changes, crawler blocks, pool/index
  changes, image-loader replacement and new services deferred until supported by
  measurements. Preserve search/social crawlers and existing abuse protection.

Rollback frontend behavior through the previous verified deployment if session,
checkout, SEO or error-rate regressions appear. Reassess normalized CPU if caching
does not reduce consumption; do not report suspension risk as resolved from tests.

References: [Vercel Fluid accounting](https://vercel.com/docs/functions/usage-and-pricing),
[Hobby allowances](https://vercel.com/docs/plans/hobby),
[Vercel terms](https://vercel.com/legal/terms),
[Supabase SSR caching](https://supabase.com/docs/guides/auth/server-side/nextjs).

## Historical release checkpoint — November 16, 2026 (America/Edmonton)

Inspected authenticated Vercel, Sentry and Northflank during November 17,
04:18–04:35 UTC (November 16 in Edmonton). **No release has been approved or
deployed.** Reliability changes remain uncommitted in both repositories. The
local frontend `.next` output is a fixture build and must never be deployed;
the eventual Git production workflow must make a fresh provider build.

### Production identity and rollback references

| Component | Verified current production identity | Release status |
| --- | --- | --- |
| Frontend | `4455ba07fa9213416628f58483c05b470727b0d8`; `dpl_G5u2f6eap9sZZPazXAJErpMLUr9c` | Vercel READY; local remediation not released |
| Backend | `4187689f79d157c4581262b8079c8006916fc89a`; build `chilly-riddle-9045`; deployment `popbox-studio-node-6bb8c479b` | Northflank running, one of one instances; local remediation not released |

Frontend owner is `casupport-5451s-projects`, team
`team_LP08DTuuRGPTNOnzioOcmlxk`, project
`prj_oKVIg6frWISBYgfIGzDfY97zrclA`, Git repository
`LouisDev314/popbox-studio-next`, production branch `main`, Node `24.x`.
Public URL: [PopBox Studio](https://popboxstudio.com/).
Current immutable URL:
[frontend deployment](https://popbox-studio-next-l9evxx1vb-casupport-5451s-projects.vercel.app).

Vercel exposes Instant Rollback. Preserve the current verified deployment above
as the rollback reference for the upcoming change. Earlier READY rollback
candidate: `dpl_ATrzfGemDiZydhinFLw4NkpSmvNv`, SHA
`6c46a1238d35b2b32eabf216dd56aab97e4de9e3`. Provider candidacy alone does not
prove that an older build is functionally suitable.

Northflank team/project/service are `popbox-studio` / `popbox-studio-node` /
`popbox-studio-node`, Git repository `LouisDev314/popbox-studio-node`, branch
`main`, with CI and CD enabled. Production origin:
[backend service](https://p01--popbox-studio-node--67d549cxhwmn.code.run).
Vercel's verified `NEXT_PUBLIC_API_BASE_URL` matches that origin. Preserve
`chilly-riddle-9045` for rollback: its SHA matches the running service and contains
the existing variant-aware checkout. Do not select pre-variant artifacts.
Do not push either production branch before explicit release approval.

### Vercel capacity and eligibility

The refreshed [team usage dashboard](https://vercel.com/casupport-5451s-projects/~/usage)
was set to Last 30 Days, with displayed interval October 17, 10pm–November 16,
9pm. Its date picker identifies `America/Los_Angeles`; retain this timezone and
range when reproducing this dashboard snapshot. Usage is team-wide; the CPU
project breakdown attributes it to `popbox-studio-next`, across environments.

| Resource | Observed usage / allowance | Remaining |
| --- | --- | --- |
| Fluid Active CPU | 3h38m / 4h; progress value 90.9127% | About 21m49s CPU, 9.0873% |
| Function invocations | 106,098 / 1,000,000 | 893,902 |
| Fluid provisioned memory | 17.9 / 360 GB-hours | About 342.1 GB-hours |
| Image transformations | 2,829 / 5,000 | 2,171 |
| ISR writes | 72,451 / 200,000 units | 127,549 |
| CDN requests | 133,996 / 1,000,000 | 866,004 |

CPU divided by all invocations in that same usage window is approximately
123 seconds per 1,000 invocations. This is an aggregate across routes,
environments, deployments and cache/traffic mixes, not a comparable per-route
optimization result. No new deployment or rolling-window reset demonstrates a
saving. Approximately 9m49s additional CPU would reach the 95% warning threshold
(3h48m of 4h), before considering usage that ages out of the rolling window.

Separately, the Production Functions dashboard's Last 12 Hours snapshot
(displayed November 16, 10:24am–10:24pm) showed 354 invocations, 0% errors,
29.7% cold starts, 562ms p75 active CPU and 10.9% p75 CPU throttle. Rounded
route totals were `/`: 79 invocations / 42s CPU; `/products/[slug]`: 119 / 32s;
`/collections/[slug]`: 43 / 6s. Do not compare this short production-only
window directly to the team-wide 30-day ratio or project it into a guarantee.

Adjacent Last 12 Hours CDN/ISR views showed 927 CDN requests; homepage cached
96.5%, product detail and collection routes cached 0%, and image requests cached
100%. ISR showed 73 time-based revalidations and zero tag revalidations, with
74 writes for each homepage segment. Segment writes are not four independent
homepage regenerations. The aggregate Cached percentage is not a breakdown of
HIT/MISS/STALE/BYPASS. Exact cache-state rates still need a matching query/export.

- **Technical capacity: Hobby capacity uncertain.** Consumption remains below
  the allowance, but no representative post-release measurements exist.
- **Reliability: insufficient comfortable headroom.** About 9% CPU remains;
  deployment/regeneration and traffic spikes have no measured safety budget.
  Hold production deployment at this checkpoint rather than assume savings.
- **Eligibility: the intended commercial storefront is incompatible with Hobby.**
  Section 4 of the [current terms](https://vercel.com/legal/terms), updated
  October 19, 2026, limits Hobby to personal or non-commercial use. Low resource
  usage does not change this restriction.

Recommendation: move the commercial storefront to an appropriate paid plan,
with the operator's explicit billing decision, then release and measure.
No plan, billing, spend, firewall, crawler or traffic-policy settings were changed.

A November 17, approximately 04:38 UTC recheck still showed Hobby and the same
READY frontend production deployment/SHA. Refreshed CPU progress was 90.9395%
(about 21m45s remaining). The eligible-plan decision and explicit deployment
approval had not arrived; no production action followed this recheck.

### Sentry readiness and remaining verification

Verified organization: `popbox-studio`; frontend project `popbox-studio-next`
(`4511240261599232`); backend project `popbox-studio-node`
(`4511241103933441`). Existing local upload credential has only `org:ci`;
a separate read-only API credential was used for inspection. No new integration
or token was created by the agent.

Vercel already contained the correct `SENTRY_ORG=popbox-studio` and
`SENTRY_PROJECT=popbox-studio-next`, and an existing `SENTRY_AUTH_TOKEN`.
System Environment Variables access is enabled, supplying
`VERCEL_GIT_COMMIT_SHA`; a separate frontend `SENTRY_RELEASE` is unnecessary for
the normal Git workflow. The existing token was initially a readable Config.
The operator saved its conversion to Secret; the dashboard verified the same
key and all existing target environments, with a successful update notice.
The token value was not revealed or printed. No production deployment followed.
The saved Vercel credential's validity/scopes must still be established by the
actual fresh upload; local credential inspection alone cannot establish those.
Vercel Secret storage prevents reading it back but still provides it to builds
and runtime. Do not describe it as a platform-enforced build-only secret.

Frontend runtime environment defaults to `vercel-production`. The SDK injects
the configured Git SHA release into runtime initialization. Historical events
demonstrate an attribution gap: NEXT-J event
`0785aba45a834eca908f9ef3b2b28fc8` has no release/Debug IDs and three
`js_no_source` errors. NEXT-B event `bed787c2ee824116b6b6d6169a1f345f` also has
no release/Debug IDs. An existing Sentry release named `4455ba07...` has no
first/last event; its existence is not proof of production source-map mapping.

The backend now locally prefers trimmed `NF_DEPLOYMENT_SHA`, falling back to
trimmed `SENTRY_RELEASE`. Northflank already injects the former and currently
has a fixed `popbox-release` Sentry label. Three new tests cover SHA precedence
and empty/whitespace fallback. This release-related fix introduces no new secret.

After approval and deployment, verify both actual deployed SHAs, frontend chunk
Debug IDs and uploaded maps, then one controlled event originating in application
code. Confirm original source/line attribution and inspect redaction of customer
data. A DevTools-only error does not prove application source mapping. No new
test event or fixture source-map upload was sent during this checkpoint.

Concrete controlled-event procedure for the approved frontend build:

1. Create a fresh anonymous Playwright browser context, with no customer account
   or stored session. Before navigation, intercept and abort only
   `https://accounts.google.com/gsi/client` in that context.
2. Open `https://popboxstudio.com/account/sign-in`. A configured Google client ID
   is required. Do not enter credentials or submit a form. The existing deployed
   application creates `Google Identity Services failed to load.` in
   `lib/auth/google-identity.ts` (currently line 115) and captures it through
   `components/auth/google-auth-button.tsx` with `auth_provider:google` and
   `auth_stage:gis_script`. This fails only the isolated browser's script load;
   it changes no production authentication policy or commerce data.
3. In Sentry, find that one event by the new frontend SHA, environment
   `vercel-production`, the two tags and a narrow recorded UTC interval. Verify
   that its application frame resolves to the deployed source and matching Debug
   ID/artifact, inspect the event's redaction, and record its event ID here.
4. Close the context, removing the local interception. Keep the event visible as
   release-verification evidence. Do not suppress or resolve unrelated issues.

This procedure has been checked against the current code but has not been run;
the test event and source-map verification remain post-deployment gates.

Fixed Sentry baseline: **2026-11-03T04:27:35Z–2026-11-17T04:27:35Z**.
Frontend environment `vercel-production`; backend `production`.

| Baseline | Observed result |
| --- | --- |
| Frontend error events by issue | NEXT-B 52; NEXT-J 10; NEXT-G 1; NEXT-H 0; observed events lack release attribution |
| Backend error events | 0 in this fixed window |
| Frontend homepage | Sampled p95 1,261.63ms; n=139 |
| Frontend product detail | Sampled p95 7,352.80ms; n=59 |
| Backend home | Sampled p95 919.59ms; n=453 |
| Backend collections | Sampled p95 527.90ms; n=1,704 |

Latency uses the current spans dataset, `is_transaction:true`, with aggregate
extrapolation disabled. Retain that setting, units, exact route grouping,
sampling/sample counts and pagination when comparing. All five known issues
remain unresolved. NODE-Y has one lifetime occurrence (September 11, 2026)
and no recurrence in the fixed baseline. Zero recent occurrences do not prove a
fix, and raw event counts without comparable traffic are not normalized rates.

### Northflank hosting readiness

The running service has one instance, 0.1 shared vCPU / 256MB, and showed four
days uptime with zero restarts for the current pod. Two read-only HEAD requests
to `/health` and `/ready` returned 200. Existing logs show
`cleanupExpiredReservations` and `cleanupExpiredPendingOrders` starting and
completing every two minutes, including 2026-11-17 04:24 UTC. This establishes
current job activity, not startup/recovery verification of the unreleased patch.

All runtime-required environment names are present, including database,
Supabase/JWKS, Stripe/webhook, email, order-token pepper, production URL settings,
Sentry and `GOOGLE_ADDRESS_VALIDATION_API_KEY`. Secret values were not exposed.

**Required probe correction, prepared but not applied:** existing HTTP readiness
uses `/health` on port 3000; change only the path to `/ready`. Existing settings
are initial delay 5s, interval 60s, timeout 10s, failure threshold 3 and success
threshold 1. `/health` is process-only; `/ready` checks DB with a 3s deadline.
The existing interval/threshold can take minutes to remove an unhealthy instance.
No startup/liveness probe is configured. The patch itself exits after exhausted
warmup retries, so do not add DB-based liveness and create restart storms.

Northflank documents restarting an exited service process; its Kubernetes
deployment manages this service. Exact numeric restart backoff/limits are not
exposed in the inspected UI and remain unverified. Do not present Kubernetes
defaults as measured Northflank settings. The local startup suite verifies one
transient retry, exit on exhaustion, and exactly-once job/HTTP initialization
after recovery. DB warmup may take about 20.1s plus process overhead; preserve
adequate startup allowance. Cross-process advisory locks and per-process overlap
guards protect scheduled cleanup concurrency.

Probe changes are held for deployment approval because changing a Pod template
can roll instances. Do not click health-check Save or Resources Update & restart
as a supposedly read-only prerequisite. Preserve the current build and verify
restart/readiness and cleanup on the approved new build before releasing frontend.

The dashboard also displays an active provider security incident notice advising
rotation of user-defined credentials created before October 30. Their rotation
status was not established; the operator should review the linked
[Northflank incident](https://status.northflank.com/cmvv0rn5a092f14rutwccodpp).
No credential rotation or destructive database operation was performed here.

### Final local validation and operator monitoring

- Frontend Node 24.13.0 / corepack pnpm 10.30.2: `test:production` passed its
  full `pnpm check` (lint, 753 tests / 126 files and production fixture build),
  cache/invalidation/live-commerce checks, sitemap/outage recovery, and successful
  homepage retention after actual 301s expiry. Separate TypeScript checking
  passed, including after generated Next types. Browser runs: 33 passed, two
  intentionally skipped mobile keyboard cases, desktop/mobile/WebKit.
- Backend Node 24.15.0 / corepack pnpm 10.30.2: after the SHA attribution fix,
  `pnpm check` passed lint and 492 tests / 46 files; separate TypeScript and
  production build passed. Focused startup/Sentry tests: 13 passed.
- The full checks had no warnings/errors. Intentional fixture 503 traces, browser
  fixture teardown connection errors, fixture image notices and browser-tool
  color warnings are test-environment output, not production reliability evidence.
- Git whitespace checks passed. Pending diffs/untracked files in both repositories
  had zero matches against known local secret values; only `.env.example` is
  tracked. No production source-map/test-event success or CPU improvement is claimed.

Existing usage notification settings were retained. The actual Hobby Alerts
page requires Pro for custom alerts; do not claim a new automatic 95% alarm was
installed. Establish an operator check now at 90% and escalate by 95% (3h48m):
inspect route CPU, invocations, bots/crawlers and regeneration; distinguish traffic
from deployment effects, report headroom, and seek approval for billing or
significant traffic changes. Do not disable commerce, auth, monitoring or crawlers.

After an approved release, record an immediate baseline and checkpoints at +6h,
+24h, +72h and +7d. No future checkpoint has occurred or been scheduled. Use the
existing dashboards without generating traffic:

1. In Vercel [Functions](https://vercel.com/casupport-5451s-projects/popbox-studio-next/observability/vercel-functions),
   select Production and an explicit interval; record SHA, timezone, start/end,
   total/per-route CPU, invocations, errors, throttle and cold-start percentage.
   Compute `CPU seconds / invocations * 1000` using the same scope/window.
2. In the adjacent CDN Requests, ISR and Image Optimization views, use the same
   interval and record cache states where available, homepage segment revalidations
   and transformation counts. Record unavailable fields rather than invent them.
   Hobby retention may prevent later historical comparisons; save each checkpoint
   when available, preserving an equivalent pre-release comparison window.
3. In Sentry Errors, use `environment:vercel-production` and the frontend SHA;
   backend uses `environment:production` and its new SHA after this fix is released.
   Check all five issue identifiers and errors per comparable traffic volume.
4. In Sentry Traces, use `is_transaction:true` and the same environment/release
   filters. Group by the existing route/transaction names; record `count()` and
   `p95(span.duration)` with extrapolation disabled and sample/pagination context.
5. Append measured results here. The immediate release remains gated on the
   operator's eligible-plan decision and explicit backend-first deployment approval.

Additional references: [Sentry upload permissions](https://docs.sentry.io/api/permissions/),
[Next.js source maps](https://docs.sentry.io/platforms/javascript/guides/nextjs/sourcemaps/),
[Vercel Secret/Config types](https://vercel.com/changelog/environment-variables-now-use-config-and-secret-types),
[Northflank health checks](https://northflank.com/docs/v1/application/observe/configure-health-checks),
[Northflank injected SHA](https://northflank.com/docs/v1/application/secure/inject-secrets),
[Vercel notification availability](https://vercel.com/docs/notifications).

## Cloudflare Workers migration

Production moved to Cloudflare Workers Free on November 29, 2026 (Mountain
time). The canonical storefront is [www.popboxstudio.com](https://www.popboxstudio.com/).
The Worker is `popboxstudio-web`, built with OpenNext and hosted on the active
Cloudflare Free zone. The [read-only preview](https://popboxstudio-web.ca-support.workers.dev/)
runs the same version and blocks private and mutating routes. Northflank,
Supabase, Stripe, Resend, and Sentry remain the existing service providers.

Direct OpenNext and vinext rendering exceeded the Free gateway's 10 ms CPU
limit. The production gateway serves static assets and delegates Next.js
rendering and runtime incremental-cache writes to a SQLite Durable Object.
This retains SSR, ISR, per-request cookies, optimized images and quiet
background revalidation within the measured Free limits. Workers KV supplies
build seeds and Cloudflare Images handles transformations through the binding.

### Production baseline

- Before cutover, Namecheap was authoritative for `popboxstudio.com`. The
  `.com` parent published no DS record. Both storefront hostnames serve HTTPS. The apex returns a 307 to
  `www.popboxstudio.com`, and `/home` returns a 308 to `/`.
- The existing storefront DNS targets are apex `A 216.198.79.1` and `www CNAME
  0f09280bb0395d82.vercel-dns-017.com.` with approximately 30-minute observed
  TTLs. These are the public storefront records. Obtain a complete Namecheap
  export and confirm effective TTLs before any delegation change.
- Representative storefront pages returned server-rendered HTML and SEO metadata.
  The sitemap returned 109 URLs. Anonymous account and admin routes redirected
  to their sign-in flows.
- Median TTFB across three public samples per route was 194 ms for the
  homepage, 282 ms for a filtered listing, 295 ms for a collection and 537 ms
  for a Kuji detail page. Repeat at the same location and cache state. Use
  Workers telemetry for invocation CPU.

### Candidate

The candidate uses OpenNext `1.20.19`, Next.js `16.4.6` and Wrangler
`4.168.0` on Workers Free. OpenNext adapts the existing Next.js build,
so the app can retain App Router SSR, route handlers, rewrites and metadata.
Version 1.20.19 fixes a cookie-handling regression in the experimental Node.js
`proxy.ts` support. vinext uses a Vite reimplementation of the Next.js APIs
and is in beta. Static export cannot serve this app's authenticated routes,
request-time catalog or API rewrite. [OpenNext support](https://opennext.js.org/cloudflare) ·
[OpenNext release](https://github.com/opennextjs/opennextjs-cloudflare/releases/tag/@opennextjs%2Fcloudflare@1.20.19) ·
[Cloudflare vinext guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/).

The Worker uses Workers Static Assets, a KV namespace for Next.js incremental
cache build seeds, two SQLite Durable Object classes for timed regeneration and
tag invalidation, and the Free Images binding for Supabase Storage transforms.
On an Images quota error, the image route serves the original source through
OpenNext's existing allowlist. The renderer also keeps each public product original
in its own SQLite storage for seven days (`worker-image-originals.mjs`). New
sizes, formats and edge locations reuse that copy, so Supabase egress follows
the catalog instead of traffic. An expired copy still serves while Supabase
returns an error. A deleted image can stay visible until its copy expires.
It also keeps every resized copy, so Images counts a photo and width once instead of
once a month. A copy is tied to the SHA-256 of its original: a photo replaced under
the same name is resized again.
Public `/media/product-images` links, used by search engines, feeds and share previews, are
served from the same stored originals. Renamed, missing and `HEAD` requests still go to the
route, which reads Supabase directly. The Kuji video alone uses Worker-first routing to
support HTTP byte ranges required by Safari. `workers.dev` allows anonymous
catalog reads and omits production service credentials from the preview build.
Its pages carry `X-Robots-Tag: noindex`. [OpenNext caching](https://opennext.js.org/cloudflare/caching) ·
[Static Assets limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests).

### Preview results

- `pnpm check:ci` passed lint, 784 tests and the Next.js build and type check.
  The local production reliability suite passed taxonomy invalidation, live
  pricing, sitemap caching and last-good homepage ISR. Across Playwright fixture
  runs, all functional cases and four separate analytics consent checks passed.
  The full browser suite was not green in one run. Five old visual baselines
  differed by the same pixels on the original and migration builds, and dev
  reloads affected some runs.
- Public HTTPS checks passed for home, product listing and detail, collections,
  search, same-origin API reads, redirects, canonical and structured metadata,
  all 109 sitemap URLs, transformed WebP images and the video `206` byte range.
  Browser verification covered the Kuji product, inventory display and local
  cart add/remove. The preview rejected a write method and private routes.
- Wrangler reported 19,111 KiB uncompressed, 4,936 KiB gzip, fewer than 100
  asset files, and 309–390 ms startup across deploys. The largest asset was the
  8.5 MiB Kuji video. The dashboard
  showed 46 MB median and 57 MB P99 memory, zero CPU-limit and memory-limit
  errors, and 107 invocations in the sampled 24-hour window.
- In the follow-up sample, per-URL median CPU was 26 ms on home, 45 ms on the
  filtered listing, 60 ms on Kuji detail, 40 ms on the Featured collection,
  32 ms on search and 25 ms on the sitemap. P95 was 436, 316, 559, 174, 58 and
  250 ms respectively. Cloudflare can allow CPU rollover temporarily. Successful
  HTTP responses in a small test do not establish sustained operation at 10 ms.
  [Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/#cpu-time-per-execution).
- A deployed 25-second CPU profile during product renders showed time in the
  generated Next.js request pipeline, routing, cache initialization and garbage
  collection. OpenNext cache interception can help existing public cache hits.
  Dynamic catalog and private routes still require live request processing.
  [Workers profiling](https://developers.cloudflare.com/workers/observability/profiling-in-production/).
- Median network TTFB across five follow-up requests per route was 371 ms for
  home, 222 ms for the listing, 274 ms for the collection and 527 ms for Kuji
  detail. These are network timings from one client. The CPU finding prevents
  a sustainable production traffic estimate.

### Vinext evaluation

The official checker scored the baseline project 97% compatible and flagged
partial support for remote images and Sentry build integration. A scratch
build used vinext `1.4.7`, React `19.3.1` and Node `24.22.1`. The separate
[vinext preview](https://popboxstudio-vinext-eval.ca-support.workers.dev/) uses
the same read-only boundary and a separate key prefix in the existing Free KV
namespace. Wrangler reported 6,042 KiB uncompressed, 2,419 KiB gzip, 191 asset
files and 50 ms startup. [Vinext compatibility guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/).

| Public route | OpenNext median CPU | OpenNext P95 CPU | Vinext median CPU | Vinext P95 CPU |
| --- | ---: | ---: | ---: | ---: |
| Homepage | 26 ms | 436 ms | 11 ms | 316 ms |
| Filtered listing | 45 ms | 316 ms | 62 ms | 411 ms |
| Kuji detail | 60 ms | 559 ms | 68 ms | 89 ms |
| Featured collection | 40 ms | 174 ms | 44 ms | 56 ms |
| Search results | 32 ms | 58 ms | 25 ms | 34 ms |
| Sitemap | 25 ms | 250 ms | 2 ms | 24 ms |

The vinext sample returned 200 on the public SSR and API routes, 109 sitemap
entries, 206 for the video range, and 404 for authenticated paths in read-only
mode. The 38 sampled invocations produced zero CPU or memory limit errors. P99
memory was 47 MB. Median network TTFB was 229 ms for home, 248 ms for the
filtered listing, 233 ms for Featured and 545 ms for Kuji detail. Both adapters
exceeded the CPU threshold on required live routes. The production build,
GitHub integration, DNS change and Vercel disconnection remain gated.

Netlify Free is a separate $0 candidate for evaluation. It supports dynamic
Next.js and caps usage at 300 credits per month. Confirm traffic headroom and
the existing 5 MiB admin upload path against Netlify Functions' roughly 4.5 MB
effective binary request limit. [Netlify Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) ·
[Netlify pricing](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) ·
[Netlify Functions limits](https://docs.netlify.com/build/functions/configuration/).

### SQLite Durable Object renderer

Workers Free supports SQLite Durable Objects with a default 30-second CPU
allowance per invocation. A thin Worker forwards the original request stream
to an object and returns its response. OpenNext runs inside the object with
the existing Next.js proxy, cache, routes, image optimization and server
rendering. Static assets and Kuji video stay outside the renderer. The current
candidate uses one fixed Durable Object identity for all render requests.
Request data cannot create another object. [Workers CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time) ·
[Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/).

The deployed single-renderer probe served the public listing, products,
collections, search, API reads, all 109 sitemap URLs and the Kuji video byte
range. The matching Cloudflare version reported 51 Durable Object fetches with
38 ms median, 206 ms P95 and 1,282 ms maximum CPU. Only one matching stateless
gateway event was recorded, at 2 ms. A larger gateway sample and the updated
four-shard preview are still required. The first three parallel cold routes
took 2.9–3.8 seconds to first byte. Follow-up samples must verify cold and warm
latency with the final topology.

The four-shard candidate built with Turbopack and OpenNext, seeded the isolated
KV prefix, and deployed as `30298f40-1a8d-4c0c-bfab-6b56419a292c`. Public SSR,
metadata, API, sitemap, preview isolation, byte range and WebP checks passed.
All 70 sampled route responses returned HTTP 200. Median network TTFB was 269 ms
for home, 321 ms for the listing and Featured collection, and 536 ms for the
Kuji detail. The first parallel requests after deploy took 2.4–2.9 seconds to
first byte.

Version telemetry showed stateless CPU P50 1 ms, P95 3 ms and maximum 11 ms.
The one stateless fetch over 10 ms was a successful image transformation.
Durable Object fetch CPU was 63 ms at P50, 472 ms at P95, and 1,029 ms maximum.
The updated preview `40dc4bce-2a97-4424-8b5d-090179bf4973` moves image
optimization and its quota fallback into the renderer. It reported 19,114 KiB
uncompressed, 4,937 KiB gzip and 272 ms startup. Production domain routes remain
absent.

The updated preview passed the same storefront checks, all 70 network samples
and 24 WebP responses across 12 image variants. The median network TTFB was
290 ms for home, 231 ms for listing, 269 ms for Featured and 532 ms for Kuji
detail. Median image TTFB was 249 ms. These timings come from one test client.

After Cloudflare's deferred object update window, the image-rendering version
recorded stateless CPU P50 1 ms, P95 3 ms and maximum 3 ms. Its Durable Object
CPU was 37 ms at P50, 375 ms at P95 and 1,260 ms maximum. A separate workerd
fixture injected the Free Images quota error into the real optimizer. It
served the original asset with a matching SHA-256 digest.
When working from Cloudflare Logs, match the renderer's own script version
because warm objects can run the preceding version for up to five minutes.
[Durable Object code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/).

Workers Free quotas are shared across renderer, queue and tag classes. These
include 100,000 Durable Object requests and 13,000 GB-seconds per UTC day.
Duration is billed at 128 MB of allocated memory while an object runs or stays
idle and cannot hibernate. An idle object that is eligible to hibernate stops
accruing duration before its actual transition. Pending I/O can hold the
renderer after the client disconnects under the current compatibility date.
Compare the account's change in usage with a quiet baseline after representative
journeys, including time spent active after responses. Measure with production
Sentry configuration present. Confirm headroom against expected live traffic
and both Worker and Durable Object budgets before cutover. [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) ·
[Durable Object telemetry](https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/) ·
[Pending I/O compatibility flag](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#durable-object-io-tasks-prevent-eviction).

The Free dashboard showed 13.1 GB-seconds across the account after the
single-renderer probe. A later dashboard sample showed 228 GB-seconds and 119
requests in the renderer namespace, with 229 GB-seconds across the account.
The last-24-hour namespace view later showed 230 requests, zero errors and P99
memory between 43 and 58 MB on the four active shards. The usage and instance
views update at different times. Keep measuring billed duration after the
objects go idle and during realistic request patterns before projecting
sustainable traffic.

After the four-shard preview sat overnight, Cloudflare reported about 5,200
GB-seconds for 306 renderer requests and one renderer error. The four active
shards showed no invocation after the final test batch. This billing sample
prevents projecting four-shard production usage from HTTP response times.
At 128 MB of allocated memory, one fixed renderer can use at most about 11,059
GB-seconds per UTC day. This leaves about 1,941 GB-seconds for the queue, tag
cache and other account objects. Their usage still needs independent checks.

The single-renderer preview `8eacb684-21ad-484d-ba1d-487c6e2341bd` reported
286 ms startup. All 70 route samples and 24 WebP responses passed again.
A warm six-client burst returned 24 of 24 HTTP 200 responses at 442 ms median,
719 ms P90 and 1.09 seconds maximum TTFB. Initial parallel requests after
deploy took 3.6–5.0 seconds. Warm home, listing, Featured collection and Kuji
detail medians were 430, 360, 447 and 703 ms. A separate fresh Vercel check
from the same workstation measured respective warmed medians of 205, 286,
294 and 516 ms. The homepage had one cache hit and four stale responses on
Vercel, and the three other routes returned cache misses. Both production
hostnames passed TLS validation and the apex returned the expected 307 to
`www`.

The single renderer logged 132 requests and zero errors, with P99 isolate
memory of 84.39 MB. Stateless CPU was 1 ms at P50 and 2 ms at P95 and maximum.
Renderer CPU was 23 ms at P50, 155 ms at P95 and 1,881 ms maximum. The account
dashboard then showed about 5,280 GB-seconds for the UTC day, including the
earlier four-shard tests. At that snapshot the queue and tag cache accounted
for 5.36 and 1.06 GB-seconds, respectively.

The mobile browser found an inline `next-themes` error from Wrangler's function
name preservation. Both Wrangler configurations now use `keep_names: false`.
Version `002bcc89-56c6-48ae-8284-6c3b7721a8c0` deployed with this setting and
reported 18,382 KiB uncompressed, 4,830 KiB gzip and 270 ms startup. The
homepage and Kuji detail rendered the bootstrap without the broken helper.
Chromium applied a saved dark theme and reported zero page exceptions on both.
[OpenNext theme script fix](https://opennext.js.org/cloudflare/howtos/keep_names).

The [Vercel baseline](#vercel-capacity-and-eligibility) averaged 3,537 function
invocations per day across team environments over 30 days. A separate production
window recorded 354 invocations in 12 hours. The current Vercel connector did
not return aggregate metrics. Measure peak production demand and Cloudflare
invocations per journey before extrapolating from that historical baseline.

Synthetic local account and admin checks exercised valid and expired sessions
on both direct OpenNext and Durable Object paths. Those checks found that the
HTTP transport folded multiple guest-order cookies and that the authenticated
admin shell returned a shared-cache directive. The guest route now uses Axios
with explicit manual redirects and a transport that keeps separate cookies.
The Worker sets `private, no-store` on protected routes, authenticated API reads
and responses that set cookies.

A local workerd fixture exercised the gateway and SQLite renderer with concurrent
sessions and streamed responses. A full Next.js Webpack fixture was packaged
by OpenNext and ran in workerd. It verified authenticated session isolation,
private cache headers, denied admin requests, and a 5 MiB admin upload with an
intact payload through the real Next.js rewrite to a synthetic backend. The
guest handoff now resolves the destination from the original order or ticket
path if a rewrite preserves the browser URL. Regression checks cover both
guest URLs and explicit handoff URLs. Local tests verified a same-origin 307,
separate cookies and `private, no-store`.

The December 12 isolated rehearsal found that Axios can return a string for a
single `Set-Cookie` header. The prior storefront handler dropped that cookie
and the fresh browser could not open the emailed order. [PR #23](https://github.com/LouisDev314/popbox-studio-next/pull/23)
normalizes that response and preserves separate headers. The exact build
opened the emailed order and a ticket link in two fresh Chromium sessions.
Both sessions received an HTTP-only cookie and landed on private pages with
clean URLs. An unsigned order API request returned 401.

After changing order access or the HTTP adapter, replay the emailed link with
the exact OpenNext build, a disposable database, a signed test webhook and a
local mail sink. Check that the exchange sends the cookie, the token is removed
from the URL and an independent anonymous order request stays private. Use a
dedicated authorized account for hosted authentication and delivery checks.

The OpenNext cache queue uses a private Worker loopback to send trusted
revalidation headers to Next.js. Public requests have these headers stripped.
In workerd, the actual queue refreshed the homepage in read-only mode, and
Next rejected an incorrect revalidation token. An in-process Sentry endpoint
received an error envelope and the synthetic release for a storefront upstream
failure. Hosted Sentry delivery, traces and source-map matching remain gated.

The local Workers candidate completed standard and Kuji checkout in the
dedicated PopBox Launch Rehearsal Stripe sandbox. Both receipts were confirmed
as test mode. The isolated backend processed one signed webhook per checkout
and converted each inventory reservation. The standard browser displayed its
guest order. The Kuji browser revealed the one ticket issued to the test order.
The rehearsal used an isolated PostgreSQL instance and suppressed email.

After these changes, `pnpm check` passed ESLint, 802 Vitest tests, and the
Turbopack production build and TypeScript check with source-map upload disabled.
The registrar's current session stopped at sign-in. The full Namecheap zone
inventory and rollback export need an authenticated registrar session before
any nameserver or DNS cutover.

### Deployment and environment

For a local Workers build, use `pnpm build:cloudflare` followed by
`pnpm preview:cloudflare`. Manual deployment from a built artifact uses
`pnpm deploy:cloudflare`. Use an isolated Wrangler configuration with no custom
domain routes for preview deployments. Set `POPBOX_PREVIEW_READ_ONLY=true` in
that configuration and set `NEXT_INC_CACHE_KV_PREFIX=renderer-preview` for
both cache seeding and runtime. Use the public catalog API, a dummy Supabase
publishable key, and empty Stripe, Google, analytics and Sentry build values in
this mode. The tracked production config sets the preview flag to `false` and
uses its own cache prefix. These explicit values replace the corresponding
preview settings when `keep_vars` preserves other dashboard-managed values.
The `workers.dev` host still enforces read-only behavior.

`pnpm build:cloudflare` also runs `scripts/patch-worker-build.mjs`. Next shares one
pending promise between visitors who open the same page, and that promise outlives the
`PopBoxNextRenderer` Durable Object. On January 2, 2027 (UTC) the renderer was replaced while
the homepage was loading, so the homepage returned 500 until a rollback. The patch gives each
renderer its own pending pages (`worker-pending-pages.mjs`). The build stops if a Next update
changes the patched code.

Native Workers Builds connects `LouisDev314/popbox-studio-next` to
`popboxstudio-web`. Pushes to `main` deploy automatically. Preview branch builds
are disabled. The production build configuration uses
repository root `/`, `NODE_VERSION=24.22.1`, `SKIP_DEPENDENCY_INSTALL=1`, and
the repository pin `pnpm@10.30.2`. Its build command is
`corepack pnpm install --frozen-lockfile && corepack pnpm build:cloudflare`,
and its deploy command invokes `corepack pnpm deploy:cloudflare`. The optional
post-upload addition `&& corepack pnpm smoke:cloudflare` verifies the expected
commit, private sign-in response, referenced JavaScript and CSS, and the
configured public Google client ID. Check the active command in Workers Builds
settings. The upload can finish before the smoke check runs, and the smoke
retries for about a minute while the deployment reaches the edge.

The GitHub main-push browser job also waits for the expected commit to reach
the canonical hostname, then verifies that sign-in hydrates and Google Identity
Services renders an enabled sign-in button. It toggles password visibility
without submitting credentials. The browser job uses no production credentials and does not run
on pull requests. To rerun it locally from the appropriate checkout, install
the repository's Chromium with `pnpm exec playwright install chromium` and
run `WORKERS_CI_COMMIT_SHA=<expected-sha> pnpm smoke:cloudflare --browser`.
Use historical smoke evidence and the dashboard deployment identity for
versions published before the HTML build commit was introduced.

Production build variables and Worker runtime variables have separate settings.
The configured API and canonical origins, Supabase, Maps, GA4 and Sentry account
for the runtime consumers described below.
[Build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/).
The build credential deploys the Worker and seeds its KV cache. Manage the
production Worker route in the dashboard. With the pinned Wrangler version,
ordinary deploys without a routes entry leave dashboard-managed zone routes
in place. Verify the dashboard route after changing the deploy tool or command.
For a manual production release, trigger Workers Builds for the reviewed
`main` revision so the regular checks and production settings apply. If an
authorized local production build is necessary, use a clean checkout, the same
production build settings and the checked-out commit SHA. Set `WORKERS_CI=1`,
`WORKERS_CI_BRANCH=main` and `WORKERS_CI_COMMIT_SHA` for
`pnpm build:cloudflare` to apply the native guard. Review the artifact before
`pnpm deploy:cloudflare`. OpenNext packages local `.env*` files into the Worker.
Keep ignored dotenv files and existing local build output out of production
release workspaces.

- Set the public `NEXT_PUBLIC_*` values from [the environment reference](../README.md#environment-variables)
  as build variables. Set `NEXT_PUBLIC_SITE_URL` explicitly to
  `https://www.popboxstudio.com`. Native `main` builds require that exact canonical
  origin, an HTTPS backend origin, an HTTPS Supabase origin and a Supabase
  publishable key. The build records the native commit in the HTML for smoke
  verification. When configured, provide a valid GA4 measurement ID. Google
  Places suggestions may be disabled. Also set the backend URL,
  canonical URL, Supabase URL and publishable key, storage bucket, storefront
  flag and Sentry DSN as Worker runtime variables where used by server-side
  resolvers.
- Store `STOREFRONT_PROXY_SECRET` as a Worker secret under **Settings → Variables and Secrets**,
  with the same random value as the backend. The gateway in `worker-preview-policy.mjs`
  removes incoming copies of its two headers, then sends the shopper's address with `/api`
  requests, so backend rate limits count per shopper. Pages rendered by the storefront's
  server send the secret alone and get a separate limit. While either side lacks the
  secret, limits count by Cloudflare address as before. Deploy the backend first, then the
  storefront, and set the Worker secret last: an older backend would write it to its logs and
  can't answer a shopper who returns to an expired checkout.
- Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in **Settings → Build → Build variables and secrets**
  for `popboxstudio-web`. Use the existing Google OAuth web client configured
  in Supabase Auth, with `https://www.popboxstudio.com` as an authorized
  JavaScript origin. Next.js embeds the ID in the browser assets at build time.
  Native Workers Builds on `main` reject a missing or malformed ID and a
  read-only preview flag. Keep the Google value empty in an isolated read-only
  preview. After editing the production build variable, run a fresh `main`
  build and verify Google’s button loads on sign-in and sign-up on the
  canonical hostname. Use an operator-controlled account to confirm session
  creation and persistence.
- Set `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_ENABLE_BUILD=true` in the
  production build environment. Store `SENTRY_AUTH_TOKEN` as a Build Secret.
  `WORKERS_CI_COMMIT_SHA` identifies the release in native Builds. Set
  `SENTRY_RELEASE` for an authorized manual build that uploads source maps.
- Use Workers & Pages → `popboxstudio-web` → Metrics and Observability for CPU,
  memory, status, and the deployment version. Preserve Sentry and consent-gated
  GA4.
  Cloudflare invocation query strings are redacted and production invocation
  logging is disabled in the repository default.
  [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) ·
  [OpenNext environment variables](https://opennext.js.org/cloudflare/howtos/env-vars).
- Workers Logs on Free includes 200,000 events per day through November 30,
  2026. Starting December 1, the shared Free observability allowance is 0.5 GB
  of ingestion per day, with seven-day retention. Restrict diagnostic sampling
  to the isolated preview and check aggregate ingestion before promotion.
  [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#pricing) ·
  [Observability pricing](https://developers.cloudflare.com/observability/pricing/).

### Production DNS and TLS

The first Namecheap save returned to BasicDNS and never reached the `.com`
parent. Reloading the registrar redirected to sign-in, which is consistent
with an expired session. The registrar did not provide a definitive cause.
After sign-in, the second save retained Custom DNS. Both
`a.gtld-servers.net` and `b.gtld-servers.net` first published the Cloudflare
delegation by 04:49 UTC on November 30. Both continued to publish
`jewel.ns.cloudflare.com` and `noah.ns.cloudflare.com` the following morning.

Before changing delegation, both Cloudflare authorities matched all ten
Namecheap records, including full values and TTLs. The cutover preserved the
other eight backend, mail and verification records. Both authorities and
public resolvers matched those eight records after cutover. A full BIND export
is stored locally in `.wrangler/dns-bridge/namecheap-dns-only.zone` in the
original checkout. The `.com` parent had no DS record before or after delegation,
so DNSSEC validators had no stale signing key to reject.

| Hostname | Cloudflare DNS | Cloudflare handling |
| --- | --- | --- |
| `popboxstudio.com` | Proxied A to reserved `192.0.2.0` | HTTPS 307 to `www`, preserving path and query |
| `www.popboxstudio.com` | Proxied CNAME to `popboxstudio.com` | Fail-closed Worker route `www.popboxstudio.com/*` |

HTTP returns a 308 to HTTPS on the same hostname with path and query intact.
Both HTTPS responses retain `Strict-Transport-Security: max-age=63072000` via a
response header rule. Universal SSL was active for the apex and wildcard before
proxying. Both hostnames passed certificate validation using TLS 1.3. The zone
uses Full (Strict) origin TLS. The existing `www` CNAME prevented creation of
a Worker Custom Domain. A fail-closed route allowed proxying and verification
before replacing the CNAME target in place, with no visit to the legacy origin
in the final routing path. [Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) ·
[Custom Domain restrictions](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

### Renderer updates and rollback

On November 30, a Workers Builds retry promoted version `5ab95f55` to 100%
of traffic. The homepage, sign-in and sign-up referenced the previous
deployment's chunk `2oxwk3iipgavp.js`. The asset request returned an HTML 404,
which prevented auth hydration. Restoring version `12ab5ed2` to 100% of traffic
restored the email sign-in form.

Cloudflare's default update mode lets an active Durable Object serve its
previous code for up to 300 seconds after the gateway and static assets switch.
Production now uses `durable_objects.code_update_strategy` with `mode: immediate`
so the renderer and static assets update together. An immediate update can
interrupt in-flight renderer or cache queue requests. `worker-renderer-retry.mjs`
sends an interrupted page view once more. It never repeats a request that can
change data, and it can't help a page that had already started to arrive. After each deployment,
check that the homepage and the account forms load their referenced JS and CSS
assets from the canonical hostname. [Durable Objects code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/).

An interrupted checkout creation can leave the origin's result unknown to the
browser. Retry the same checkout details with the original idempotency key so
the backend can recover the existing reservation and Session. During cache
recovery, check the last successful page and then verify that a later refresh
publishes new data. An unfinished in-memory refresh can disappear on reset.
The pinned queue restores persisted failures for the same build and discards
entries from a different build.

An isolated December 7 workerd run on storefront `921b949` confirmed that a
checkout retry returned the same fixture Session after an abrupt restart. A
persisted failed refresh resumed through its alarm. An unfinished refresh left
the last successful page available through restart, and resubmission rebuilt
the page. The fixture held the synthetic origin open to interrupt real gateway
forwarding and verified one recorded checkout receipt. Cloudflare applies its
own shutdown rules to in-flight HTTP and RPC during a hosted code update.
[Cloudflare shutdown behavior](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/#shutdown-behavior).

Use Wrangler to identify the live deployment and a retained candidate before
changing traffic. Match each version to its Git SHA in Workers Builds. Set
`ACTIVE_WORKER_VERSION` and `ROLLBACK_WORKER_VERSION` to the matching IDs from
the deployment history before inspecting each version.

```sh
pnpm exec wrangler deployments status --name popboxstudio-web --json
pnpm exec wrangler deployments list --name popboxstudio-web --json
pnpm exec wrangler versions view "$ACTIVE_WORKER_VERSION" --name popboxstudio-web --json
pnpm exec wrangler versions view "$ROLLBACK_WORKER_VERSION" --name popboxstudio-web --json
```

Compare the renderer, queue and tag-cache classes, SQLite schema expectations,
KV namespace and cache prefix, self-reference, assets and image bindings.
Review the Git diff for changes to storage, environment, cache keys and
storefront behavior. Select a version from the current `renderer-v2` class
layout.

The December 7 preflight compared version 25
(`974022c2-5f71-4ef7-9d55-98ec4a723ffb`, Git `921b949`) with the previous
production version 24 (`3a2b51ba-06cb-44fd-8b37-ad9621dab584`, Git `ed3dcd0`).
Their persistent bindings and runtime settings matched. The source delta was
the mobile overlay keyboard focus fix and its test. Rolling back to version 24
would restore the older keyboard behavior.

On December 12 Edmonton time, Worker 37 (Git `f8cdd56`) was verified at
100% traffic. It shares the runtime settings and persistent bindings of
retained Worker 36 (Git `f916f91`). Returning to Worker 36 restores the
guest email link defect. Redeploy the verified GitHub fix to restore guest
link access. Check the deployment history and Git diff before
selecting any older version. Older pages can still request assets from the
version they loaded.

On December 13, Worker 39 (`af2588a3-daf7-45ba-b811-2008b995aa92`, Git
`d06cbde`) served 100% of traffic. Its persistent bindings and script runtime
settings matched retained Worker 38 (`e55f921c-b850-4d0d-8886-cfc409b99a29`,
Git `df8a992`). The single changed source file adds a staff order item's link
to its product page. Worker 38 keeps the responsive admin layout and the guest
email link fix. Recheck live versions and bindings before choosing this pair.

Once the candidate and its compatibility are confirmed, activate it with the
same immediate update mode used by the production deploy.

```sh
pnpm exec wrangler rollback "$ROLLBACK_WORKER_VERSION" --name popboxstudio-web --durable-objects-code-update-mode immediate
```

A rollback puts the chosen version at 100% traffic. It changes code, assets and
version-scoped configuration. SQLite and KV data, Supabase data and schema,
Workers Builds variables and external provider state need their own recovery
if affected. Cloudflare retains the 100 newest versions for rollback. Pages
loaded before the change may still request assets from the replaced build.
[Workers rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

Afterward, confirm the chosen version is at 100% in Wrangler. Set
`ROLLBACK_COMMIT_SHA` to that version's built Git SHA and run the existing
smoke with Chromium installed.

```sh
WORKERS_CI_COMMIT_SHA="$ROLLBACK_COMMIT_SHA" pnpm smoke:cloudflare --browser --wait-for-deploy
```

Check private cache controls, a current product page and one known image.
Watch renderer and queue errors after traffic moves. The smoke checks the
expected release, referenced assets, sign-in hydration and Google button
initialization. Complete an operator Google sign-in separately if recovery
involved authentication.

The Google client ID travels with each built version. If a Google configuration
change regresses production, select a retained version whose Google button and
authentication were verified, or restore the previous working build value and
run a fresh production build. Verify sign-in again after recovery.

On December 1, the GitHub merge of [PR #4](https://github.com/LouisDev314/popbox-studio-next/pull/4)
passed application CI while the Cloudflare Builds settings endpoint returned
HTTP 500. The existing Workers Builds connection accepted a manual build for
the verified `main` commit `625e342`. Version `e59436a8-f085-4397-b93c-66e35c6e689a`
went live and Google Identity Services initialized on sign-in and sign-up.
The initial smoke check ended before the edge served the new sign-in bundle.
The same command passed against the active version after propagation. If a
future push leaves no build record, confirm the commit on `main` and trigger
that exact revision with the supported Workers Builds CLI.
`cf builds create <worker-tag> --branch main --commit-hash <commit-sha>`

Keep the Cloudflare records, Worker routes and registrar delegation in place
during application recovery. If a retained version cannot run safely against
current bindings or persistent data, restore the last known-good application
change through GitHub and deploy a newly built `main` revision. Correct
incompatible configuration or storage changes before promoting the build.
Domain delegation repair is a distinct outage procedure. Compare the saved
zone export, Cloudflare's assigned nameservers and public resolution if the
DNS path itself fails.

### Verification of the GitHub deployment

- Pull request [#1](https://github.com/LouisDev314/popbox-studio-next/pull/1)
  passed GitHub CI and merged as `d8c66799`. Workers Builds completed build
  `88c47283-f55d-44d8-a08f-526eb39da480` and uploaded version
  `be6b2900-f203-4e47-81c4-677c9edae4f3`. The build log measured 18,529 KiB raw,
  4,857 KiB gzip and 566 ms startup. Runtime settings activated on version
  `1b08c9b7-05fe-4acc-911e-ffba57940184` with the same application build.
- The isolated deployment served all 109 sitemap URLs, 24 of 24 samples of
  transformed images and 70 of 70 route samples. It passed SSR, JSON-LD,
  preview isolation, redirect and video range checks. In a six-client burst,
  24 of 24 requests passed at 633 ms median, 1.12 s P90 and 1.30 s maximum TTFB.
  Initial responses after promotion took 3.5–4.3 s. Warm medians for home,
  listing, Featured collection and Kuji detail were 400, 482, 565 and 699 ms.
- A controlled browser error from the exact build reached existing Sentry.
  Sentry matched the deployed chunk to its uploaded source and map via Debug ID
  and resolved the error to `components/layout/store-banner.tsx:46` in release
  `d8c66799`. Its exact trace contained four Cloudflare `production` server
  root spans, including `GET /`. Sentry keeps Vercel spans in
  `vercel-production`. Server error delivery also passed a local fixture.
- A live tail of eight anonymous requests on version `1b08c9b7` measured
  0–1 ms gateway CPU. Renderer samples measured 42–134 ms for storefront
  renders. The preview denied the private account route before rendering.
  The browser and HTTP checks returned all 109 sitemap entries.
- The November 27 Cloudflare account snapshot showed 986 of 100,000 Worker
  requests and 3,458 of 200,000 observability events. Durable Objects used
  approximately 6,400 GB-seconds and 1,910 requests, including the earlier
  four-shard test. The cache queue and tag cache used 11.9 and 1.66 GB-seconds.
  Workers KV showed 578 reads and 246 writes. Images showed 80 of 5,000 unique
  November transformations. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) ·
  [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) ·
  [Workers KV pricing](https://developers.cloudflare.com/kv/platform/pricing/) ·
  [Images pricing](https://developers.cloudflare.com/images/pricing/).
- The current catalog takes six external reads on a cold sitemap data load.
  The general pagination guard allows up to 51 for a larger catalog. Recheck
  the sitemap and external subrequests as the catalog approaches 50 pages.
  Cloudflare Free allows 50 external and 1,000 internal subrequests per
  invocation. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/#subrequests).

### Runtime cache write allowance

A cold Chromium journey through the homepage, Kuji listing, sort, detail and
cart requested 90 Worker-routed resources and 51 directly served assets. The
Worker-only allowance is roughly 1,100 such additional journeys per day at the
November 27 snapshot. With 45 or 90 additional queue and tag object requests
per journey, the Durable Object allowance would permit 726 or 544 additional
journeys, respectively. Those extra RPC counts represent sensitivity scenarios.
The browser disabled its HTTP cache for measurement. This sample excludes peak
production demand and protected-route traffic.

Vercel's Production dashboards for November 28, 06:35–18:35 UTC showed 424
function invocations and about 2,100 CDN requests including assets. The dated
Hobby view rejected a longer observation window. If the same rate held for a
full day and every CDN request invoked the Worker, this would be about 4,200
Worker requests per day. A scenario with three Durable Object requests per
CDN request yields about 12,600 per day. Both request limits are 100,000 per
UTC day. The production window and test traffic mix give a starting estimate.
Peak demand and throughput during a production burst remain unverified.
[Vercel Functions](https://vercel.com/casupport-5451s-projects/popbox-studio-next/observability/vercel-functions) ·
[Vercel CDN Requests](https://vercel.com/casupport-5451s-projects/popbox-studio-next/observability/cdn-requests).

The same journey touched six public routes with five-minute revalidation.
Refreshing those routes and two taxonomy keys every five minutes, plus an
hourly sitemap, would require 2,328 writes per day before deployments. To
preserve freshness, the renderer stores live writes and invalidation markers
in its own SQLite storage. The OpenNext adapter keeps its existing keys and
timestamps. KV continues supplying about 45 build seeds per deployment, and
the migration uses the existing queue and tag objects. A deleted seed stays
hidden until regeneration replaces its marker. Watch the shared SQLite budget
of 100,000 row writes, 5 million row reads per UTC day, and 5 GB total storage.
[Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

Every release saves its pages under its own build ID. Before December 28, nothing
removed the pages of earlier builds, and the renderer grew from 54 MB on December 10
to 389 MB on December 28. One object holds at most 1 GB on Workers Free, and a full
object refuses new pages. Now each saved page also removes up to 10 entries of earlier
builds (`worker-incremental-cache.mjs`), starting one hour after the build. Only one
version of the renderer runs at a time, so the hour covers a rollout that is still
settling. Removals count as row writes. Product images are never touched. A rollback
to an older version starts from its KV build seeds and saves its pages again.

KV build seeds also stayed after each release: 95 production builds and 582 MB of the 1 GB Free
limit on December 28, growing by about 46 MB a day. OpenNext uploads the seeds before the new
version and stops if an upload fails, and Cloudflare refuses writes past the limit. A full KV
would therefore block releases, while the live site keeps running.

`pnpm deploy:cloudflare` now first runs `scripts/clean-kv-seeds.mjs --delete`. It asks Cloudflare
which version is live, reads the build ID from that version's code, and keeps the live build and
the newest five. It removes at most 800 seeds per UTC day, because Workers Free allows 1,000
deletes and emails a warning at 90%. The day's count is kept in KV under `seed-cleanup/<date>` and expires after two days.
When anything is unclear it removes nothing, and the release goes on either way. It never touches
other prefixes, such as `renderer-preview`. Rolling back to a build without seeds still
works: a local Worker with an empty KV rendered each page on its first visit.

`node scripts/clean-kv-seeds.mjs` lists the old builds and their sizes without removing anything.
Don't run it with `--delete` by hand during a release: the new build isn't a version yet.
[KV limits](https://developers.cloudflare.com/kv/platform/limits/) ·
[KV pricing](https://developers.cloudflare.com/kv/platform/pricing/).

[PR #2](https://github.com/LouisDev314/popbox-studio-next/pull/2) merged this
change into `main` as `603d3153`. `pnpm check` passed 806 tests, lint, the
production build and TypeScript checks. The exact `pnpm check:ci` command also
passed locally with the repository's loopback fixture. A real workerd fixture
round-tripped a 1,750,043-byte cache entry and retained both the entry and its
invalidation markers across a restart. The complete OpenNext fixture
regenerated a stale homepage through the real queue, persisted the page and
collections in SQLite, and served the last successful homepage during a
simulated origin 503. Both fixtures recorded zero runtime KV writes or deletes.

An exact local workerd and OpenNext fixture refreshed an expired synthetic
Supabase session on stale public HTML and RSC. Both rotated-cookie responses
were `private, no-store`. Subsequent anonymous and independent-account cache
hits returned no session cookies or account data, and both stored SQLite rows
were free of session markers. The rotated cookie authenticated protected
requests while anonymous requests redirected with `private, no-store`. The
fixture ran with network access denied. The `workers.dev` gateway still strips
credentials, so this isolated test complements hosted public checks.

A mobile Chromium sample used a 393 × 851 viewport and a fresh context for
each of three navigations per platform and route. Homepage median LCP was
596 ms on Cloudflare and 396 ms on Vercel. Cloudflare's first homepage sample
reached 3.47 s after an idle interval. Kuji detail medians were 876 ms on
Cloudflare and 820 ms on Vercel. Cloudflare painted a product image as its
largest element. Vercel painted a heading and returned six image errors across
the three detail navigations. All 12 documents returned 200, and neither
platform produced a browser page exception. This is a small lab comparison.

Manual preview version `82664c64-1ad7-4452-9ce8-0164b150bc04` measured
18,384 KiB uncompressed, 4,832 KiB gzip and 284 ms startup. It passed 70
route samples and 24 image variant responses, and returned all 109 sitemap
URLs. The 24-request six-client burst had 357 ms median and 1.01 s P90
TTFB. A separate 24-request expiry window returned 200 on all three routes
and observed a stale-to-hit cycle on each. The November 28 account snapshot
recorded 451 Durable Object requests, 831 SQL rows read, 28 SQL rows written,
and 46.9 GB-seconds. All three classes had zero errors in that daily view.
Workers KV stayed at exactly the 45 seeded keys with zero deletes. The test
used the isolated read-only hostname, and peak production demand is unverified.
A live tail filtered to this version recorded 0–1 ms of stateless gateway CPU.
Four matching renderer samples ranged from 116 to 707 ms, including first
requests after an idle interval. The current Cloudflare Free limits are 10 ms
for the gateway and 30 s for each renderer invocation.

The native GitHub push event for `603d3153` reached Cloudflare. Native build
`b029547c-d4da-40cb-860a-f8d3d9ba743d` terminated during initialization and
reported that the linked repository was unavailable. The repository remained
accessible through GitHub's site, and the installed Cloudflare app still showed
active repository access. GitHub displayed an account restriction during OAuth
authorization. The manual preview ran while access was restricted. The
subsequent native builds passed before production DNS changed. [GitHub OAuth authorization](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/authorizing-oauth-apps) ·
[GitHub appeal and reinstatement](https://docs.github.com/en/site-policy/acceptable-use-policies/github-appeal-and-reinstatement).

### Production verification and operating limits

- GitHub access was restored. Pushes `2995359`, `f8fd066` and `662bc92` built
  automatically from `main`. Build `a6c519be-14d4-44cd-99ab-c348ba8a3325` deployed
  Worker version `21bd3c67-b608-4e7e-92da-d76b7d31dd6e` and received 100% of traffic.
  GitHub still reports successful Workers Builds and application CI checks on
  `662bc92`. Cloudflare's `main` builds were enabled after Vercel was disconnected.
- The exact release passed lint, TypeScript, the Next.js build, 807 unit tests
  and both event browser tests. The hosted candidate returned 200 for all 70
  representative route requests and all 24 image variants. A six-client burst
  completed 24 requests at 407 ms median and 769 ms P90 TTFB. The build measured
  18,691.66 KiB uncompressed, 4,880.21 KiB gzip and 293 ms startup.
- Production passed all 41 anonymous HTTP checks through ordinary DNS, including
  redirects, TLS, HSTS, SEO metadata, 109 sitemap URLs, two Kuji image types,
  the same-origin catalog API, and private account and admin cache policies.
  Desktop and mobile browser checks covered navigation, search, product detail,
  and adding and removing an item from the browser-local cart. The mobile
  product session reported zero browser errors or warnings.
- Isolated fixtures tested Supabase cookie refresh, cross-session cache
  isolation, standard and Kuji checkout, and event cookie and origin
  enforcement. The checkout form also rendered in desktop and mobile fixtures
  without contacting Stripe. In production, anonymous account routes redirected
  to sign-in and private event and admin APIs returned 401. Production
  customer sign-in, authenticated admin changes, order creation, live checkout,
  and Kuji draws were outside the live test set.
- The exact `662bc92` release delivered a controlled event to Sentry and
  mapped the production stack to `components/layout/store-banner.tsx:46`.
  In the first 8 hours 40 minutes sampled after cutover, Sentry recorded 2,048
  frontend and 931 backend HTTP server root spans in `production` and zero
  error events. The Worker recorded 1,882 requests and zero runtime errors in
  the same window. Gateway CPU was 0.94 ms at P50 and 2.62 ms at P99. A
  version-scoped tail on the canonical hostname measured 0–1 ms in its sample.
- Cloudflare Billing showed active Workers Free and a Free zone plan. At the
  November 30 morning snapshot, the Worker had about 2,050 invocations and zero
  Worker errors over 24 hours. The account showed 1,873 of 100,000 Worker
  requests for the UTC day. Durable Objects had used 3,850 of 100,000 requests
  and 4,160 of 13,000 GB-seconds, with 4.98 MB of SQLite storage. Renderer P99
  memory was 69.29 MB against 128 MB. Its invocation errors broke down as
  11 client disconnects and zero CPU-limit, memory-limit, internal or exception
  events. The request budget has substantial headroom at observed traffic.
  Durable Object duration was the closest measured quota at 32% of its daily
  allowance by the morning check. Peak demand still needs a longer sample.
  Additional hosting cost is $0/month on Free. Exceeding a Free quota can
  reject operations. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) ·
  [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- For follow-up deployments, review build minutes, external subrequests, SQLite
  duration and rows, KV reads and build-seed writes, image transformations, and
  the shared log allowance. Compare the live metrics with the historical
  baselines above. Use Workers Metrics for request and CPU counters and the
  Durable Objects error chart for renderer-specific outcomes. Keep provider
  secrets masked in dashboard settings and keep the production frontend
  release in Sentry's `production` environment.

### Historical Vercel decommissioning

Vercel was disconnected from GitHub on November 30. The project had zero
deploy hooks and production Cloudflare DNS had no Vercel origin. December 1
probes of the retained deployment returned HTTP 402 `DEPLOYMENT_DISABLED`.
Use Cloudflare version rollback or GitHub redeployment for application recovery.
