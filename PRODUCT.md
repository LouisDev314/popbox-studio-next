# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

PopBox Studio serves the whole range of anime shoppers in Canada, with no single segment ranked above the others:

- **Newcomers and beginners**: people new to anime merch or to Ichiban Kuji who need plain explanations and a guided path (the store already ships a "What is Ichiban Kuji" explainer).
- **General anime fans**: browsing figures, plushies, and merch from series they like.
- **Collectors and enthusiasts**: chasing specific figures and Kuji prize tiers, who know the terminology and expect accurate stock, variant, and prize information.
- **Gift shoppers**: buying for someone else, often without fan knowledge.

Their job: find something worth buying (or a Kuji draw worth playing) quickly, trust that it's authentic and fairly priced, and check out in CAD with Canadian shipping and tax handled.

Secondary user: the **owner-operator**, a single person who runs the admin (products, variants, media, Kuji prizes, collections and tags, orders, refunds, shipping and banner settings, legal/FAQ content).

## Product Purpose

A single-vendor online store for anime merchandise and Ichiban Kuji, shipping within Canada only. It lets Canadian fans buy authentic merch and play real Ichiban Kuji draws online, with prizes revealed in the browser and shipped to them. Success means shoppers find and buy with confidence, Kuji players trust the draw, and one person can run the whole operation from the admin.

## Positioning

- **Online Ichiban Kuji for Canada**: real Kuji draws online, with backend-allocated tickets, a video reveal (single ticket or reveal-all), and prizes shipped within Canada.
- **Authentic, fairly priced, high quality**: only genuine products, at fair prices, in good condition. This is a core promise, not a tagline.
- **Curated, focused catalog**: a picked selection, not a giant wall of random stock.
- **Canadian-native commerce**: CAD pricing, Canadian tax and shipping quoted by the backend before payment, no cross-border surprises.

## Operating Context

- Shoppers arrive on mobile and desktop, typically through search, social links, or direct visits to www.popboxstudio.com.
- Purchase flow: browse or search → product detail (standard variants or Kuji) → cart → checkout form with Canadian address confirmation and a live quote → Stripe Checkout → backend-confirmed order. Guests can check out; customers can sign in (email or Google) for order and Kuji history.
- Kuji flow: buy tickets → the backend allocates them → reveal one at a time or all at once with the video overlay → summary of prizes won.
- In-person: a convention Kuji kiosk mode (`/event`) exists for events, with on-site drawing.
- The owner works in the admin at a desk, handling catalog upkeep, fulfilment, shipment updates, and refunds.

## Capabilities and Constraints

- Product types are only `standard` and `kuji`.
- Canada-only shipping; Canadian provinces and postal codes; Canadian phone required at checkout.
- Money is integer cents in CAD. The backend is the source of truth for pricing, inventory, tax, shipping, Kuji ticket allocation, prize results, and payment. The frontend never assumes payment success.
- Cart and wishlist are client-owned and persisted in the browser.
- Guest order and ticket pages are protected by backend-issued cookie sessions.
- Separate backend repo (`../popbox-studio-node`); this repo is a Next.js frontend deployed to Cloudflare Workers.
- Terminology: "Ichiban Kuji" / "Kuji", "ticket", "prize", "reveal", "draw", "collection", "type", "tag", "variant".

## Brand Commitments

- Name: **PopBox Studio**. Logos: `public/store-logo.png`, `public/logo-kuji.png`.
- Promises the brand must never undercut: authentic products, fair prices, high quality.
- Existing storefront voice (from the About page): friendly, plain, fan-to-fan ("made by people who actually like anime merch"), low jargon, no hype for its own sake.
- Project rule: premium, modern, restrained, product-focused; no clutter.

## Evidence on Hand

- Kuji media: `public/kuji-reveal-desktop.mp4`, `public/kuji-reveal-mobile.mp4`, their posters, `public/kuji-ticket-print.webp`, `public/kuji-box-open.webp`, `public/kuji-box-ticket-print.webp`, `public/kuji-prizes-abc.webp`, `public/kuji-bottom-cta.webp`.
- Real catalog content and product images come from the backend/admin.
- Existing copy: About, FAQ, legal, and contact pages.
- **None on hand; do not fabricate:** customer testimonials, reviews, ratings, press mentions, sales or customer counts, authenticity certificates or licensor partnerships, and guarantees beyond what the legal pages state.

## Product Principles

1. **Trust before excitement.** Authenticity, fair pricing, and accurate stock and prize information come first; Kuji fun never hides odds, costs, or terms.
2. **Welcome everyone.** Every surface works for a first-timer and a collector alike: explain without talking down, and stay precise without gatekeeping.
3. **Curated over crowded.** Show fewer, better things; let the products lead.
4. **The backend is the truth.** The UI reflects backend state honestly and never fakes success, stock, or results.
5. **One person runs it.** Admin work stays fast, legible, and safe for a single operator.

## Accessibility & Inclusion

Target: **WCAG 2.1 AA** across the storefront, checkout, Kuji reveal (including reduced-motion handling and accessible alternatives to the video reveal), and admin. Every change is checked on mobile (390 px) and desktop.
