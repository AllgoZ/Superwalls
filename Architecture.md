# SuperWalls – Architecture

How the system is put together and why. For setup and day-to-day use see [README.md](README.md); for the staff admin panel see [Admin-CMS.md](Admin-CMS.md); for current status and next steps see [handover.md](handover.md); for agent/contributor rules see [CLAUDE.md](CLAUDE.md).

## 1. Principles

1. **The browser is untrusted.** It holds only the Supabase *publishable* key. Prices, totals, stock, payment status and order ownership are decided on the server or in the database, never taken from the client.
2. **The database is the authority.** Every state change to orders, payments and inventory happens inside a `SECURITY DEFINER` Postgres function that runs in one transaction and enforces its own invariants (CHECK constraints, partial unique indexes, row locks).
3. **No payment is ever assumed.** An order becomes `placed` only inside `finalize_payment`, called from a *verified* provider event. Redirects and client callbacks prove nothing.
4. **Online payment only; guest and registered checkout share one pipeline.** No Cash on Delivery.
5. **Provider-neutral payments.** One `PaymentGateway` interface; the app does not know which gateway is behind it. Razorpay is the implemented adapter; when the selected gateway is not fully configured the app reports "payment not configured" rather than simulating success.

## 2. System overview

```
 Browser (React 19, Zustand cart)
   │  publishable key + user JWT                    fetch (JSON)
   ├─────────────── Supabase (PostgREST/RLS) ◀──┐        │
   │   products, own profile/addresses/orders   │        ▼
   │                                            │   Next.js Route Handlers  /api/*
   │                                            │   (server-only modules)
   │                                            │        │ pg Pool, verified TLS (pinned CA)
   │                                            │        ▼
   └──── Supabase Auth (email + password) ──────┴──▶ Postgres
                                                     tables + RLS + SECURITY DEFINER functions + pg_cron
 Payment gateway ──signed webhook──▶ /api/payments/webhook/<provider>
 Image hosts ──pictures──▶ browser: Cloudflare R2 (catalog and admin uploads; Supabase Storage / Cloudinary are fallbacks)
```

- **Next.js 16.4** App Router with Cache Components (`cacheComponents`, `partialPrefetching`), React 19.3, Tailwind v4, shadcn/base-ui, Zustand, react-hook-form + zod 4. Next 16 differs from older versions; read `node_modules/next/dist/docs/` before changing framework-level code (see [AGENTS.md](AGENTS.md)).
- **Two data paths**
  - *Read path (browser → Supabase directly):* products, and a signed-in user's own profile, addresses, orders. Safe because of RLS and column-level grants.
  - *Write path for money/stock (browser → `/api/*` → Postgres):* checkout, retry, verify, tracking, claim. The browser has no write access to orders, payments or stock at all.
- **No service-role key exists or is used.** Privileged work uses the server's own Postgres connection (`SUPABASE_DB_URL`: the IPv4 session pooler locally, the **transaction pooler on port 6543 on Vercel**) and the `SECURITY DEFINER` functions. This avoids a key that could leak to the frontend.

## 3. Repository layout

| Path | Contents |
|---|---|
| `src/app/(main)/` | Pages with the site chrome: home, orders, track, login, signup, profile, help, privacy, terms, blog, and the CMS-published about, contact, shipping, refund-policy |
| `src/app/(flow)/` | Focused flow pages (minimal chrome): cart, checkout, `checkout/return`, buy, product detail |
| `src/app/api/` | Route Handlers (trusted server operations), see §6 |
| `src/app/sitemap.ts`, `src/app/robots.ts` | Crawler files, generated from the catalog, published CMS pages and blog posts |
| `src/app/admin/` | Staff admin panel (own layout, `login`, and the protected `(panel)` group), see §11 |
| `src/proxy.ts` | Admin only: refreshes the httpOnly admin session and redirects visitors with no session to the login page |
| `src/app/pay/razorpay/`, `src/app/pay/sandbox/` | Razorpay checkout hand-off page; dev-only fake gateway page |
| `src/components/` | `admin`, `auth`, `cart`, `checkout`, `orders`, `profile`, `shop`, `layout`, `common`, `brand`, `ui` (shadcn) |
| `src/lib/server/` | **Server-only** code: `db.ts` (pg Pool, `withTransaction`), `http.ts` (handler wrapper, rate limit, origin), `auth.ts`, `checkout.ts` (use-cases), `commerce-config.ts` (delivery rules from the DB), `content.ts` (cached public CMS readers), `guest-token.ts`, `errors.ts`, `supabase-ca.ts`, `r2.ts` (Cloudflare R2 uploads), `dtdc/` (courier), `payments/`, `admin/` (session, op dispatcher, ops, queries, exports, `documents/` order Excel and PDFs, `media.ts` image storage + URL allow-list) |
| `src/lib/checkout/` | `contract.ts` (zod request/response schemas shared by client and server), `local-state.ts` (guest token refs, pending checkout) |
| `src/lib/services/` | Client-side service layer: `contracts.ts` (interfaces), `repositories.ts` (backend switch), `supabase/*` (RLS reads), `api.ts` + `checkout.ts` (calls to `/api/*`), `mappers.ts`, `unavailable.ts`, `mock/` (demo catalog) |
| `src/lib/{types,validation,config,orders,formatters,commerce,stores,hooks}` | Domain types, zod schemas, config (`commerce.ts`, `env.ts`), status metadata, pricing helpers, cart store, hooks |
| `src/lib/cloudinary.ts` | Builds the resized Cloudinary delivery URL (safe on both sides), see §8 |
| `src/lib/blog/` | Blog posts as typed Markdown files, listed in `index.ts` |
| `src/lib/analytics.ts` | The shop events sent to the Tag Manager data layer, see §8 |
| `src/lib/server/whatsapp/`, `src/lib/whatsapp/` | WhatsApp Cloud API client, template mapping, dispatcher and webhook handling; shared names |
| `supabase/migrations/` | `0001` schema, `0002` RLS, `0003` functions, `0004` demo catalog (seeds only a database without real products), `0005` pg_cron, `0006` admin access + audit log, `0007` catalog / stock ledger / Storage, `0008` order admin + promotions, `0009` store settings, `0010` storefront content, `0011` WhatsApp consent, message log and queue trigger, `0012` DTDC shipments |
| `supabase/certs/` | Pinned Supabase root CA for verified TLS |
| `scripts/` | `db-migrate`, `db-verify` (73 checks), `api-verify` (100 checks), `admin-verify` (+ `.catalog/.orders/.inventory/.cms/.settings` modules), `r2-verify` (live R2 checks), `catalog-import` + `catalog-products` + `catalog-r2` (real products and their pictures), `admin-bootstrap`, `db-url` helper |
| `product images/` | Source pictures for the catalog import; the folder name is the price in rupees (deliberately not tracked in git) |
| `prompts/` | Original brief and the Supabase/payment amendment (the spec), plus the CMS, R2 (storage and catalog), Razorpay and Cloudinary plans |

Import rule: anything under `src/lib/server/` starts with `import "server-only"`; client components must never import it. Shared shapes live in `src/lib/checkout/contract.ts`, which is safe on both sides.

## 4. Data model (Postgres)

| Table | Purpose / key constraints |
|---|---|
| `products` | `id text pk`, `price_paise`, `stock`, `stock_reserved`, `sort_order`, `is_active`, `is_demo` (marks demo rows; the live database has none). `CHECK (stock_reserved <= stock)` makes overselling impossible. Public read of active rows. |
| `profiles` | 1:1 with `auth.users` (created by trigger). User may update `full_name`, `mobile` only. |
| `addresses` | Per-user saved addresses; a trigger keeps exactly one default. |
| `orders` | `customer_type` (`guest`/`registered`), `user_id` (restrict), contact, `address_snapshot`, `payment_status`, `order_status`, amounts in paise, `idempotency_key` (unique), `guest_tracking_token_hash`. Constraints: `orders_ownership` (registered ⇒ owner and no token; guest ⇒ token and no owner) and `total = subtotal − discount + delivery`. |
| `order_items`, `order_status_events` | Line snapshots (name/price at purchase) and the status timeline. |
| `payments` | One row per attempt. Partial unique indexes: at most one *live* attempt per order. Stores provider order/payment ids. |
| `payment_events` | Webhook/verification log, `UNIQUE (provider, event_id)` for replay protection. |
| `inventory_reservations` | Per order/product hold with `expires_at`; statuses reserved / confirmed / released / expired. |
| `rate_limits` | Counter buckets keyed by (route, client) for DB-backed limiting that works across serverless instances. |
| `order_number_seq` | Source of `SW-…` order numbers (not secrets). |
| `admin_members`, `admin_role_permissions`, `admin_activity_logs` | Staff identity, the role → permission matrix, and the append-only audit trail (0006). No browser access. |
| `categories`, `inventory_movements` | Product categories (public read of active rows) and the append-only stock ledger (0007). |
| `promotions`, `promotion_redemptions`, `order_notes` | Coupons, one redemption row per order that used one, internal order notes (0008). No browser access. |
| `store_settings` | Key/value business settings; `is_public` rows (store, delivery, contact, footer) are readable by the storefront (0009). |
| `homepage_banners`, `cms_sections`, `cms_pages`, `faqs` | Storefront content (0010); the public may read only published / active / visible rows. |
| `whatsapp_messages` | One row per order and notification type: queue and delivery log (0011, §7a). No browser access. |
| `shipments` | One DTDC consignment per order: state, number, courier status and DTDC's last replies (0012, §7b). No browser access. |

Images are stored as **public URL strings** (not files) in `products.images` (jsonb `[{src, alt}]`), `categories.image_url`, `homepage_banners.desktop_image_url/mobile_image_url` and the `store_settings` logo; the files themselves live in Supabase Storage, Cloudflare R2, Cloudinary or the app's own `/products/` folder (§8.1). `order_items.image_src` snapshots the first product image at purchase.

Catalog columns added in 0007: `category_id`, `sku`, `low_stock_threshold`, `is_featured`, `seo_title`, `seo_description`, `archived_at` (archive = `is_active=false` + `archived_at`; a product's `id` is its permanent URL slug). Order columns added in 0008: `refunded_paise`, `cancel_reason`, `cancelled_at/by`, `promotion_id`, `coupon_code`.

**Statuses** (kept separate on purpose): payment `pending, initiated, paid, failed, cancelled, refunded, partially_refunded`; order `pending_payment, placed, confirmed, processing, shipped, out_for_delivery, delivered, cancelled`.

### Row Level Security (`0002_rls.sql`)

Revoke-all, then grant narrowly: products readable by everyone; profiles select + update of two columns; addresses CRUD on own rows; orders select own, **with column-level grants that exclude the token hash and idempotency key**; items/events readable through the owning order; `payments`, `payment_events`, `inventory_reservations`, `rate_limits` have **no** client access. Guest orders have no owner, so no policy matches them: they are reachable only through `get_guest_order`.

### Functions (`0003_functions.sql`)

All are `SECURITY DEFINER`; a final loop revokes `EXECUTE` from `public`/`anon`/`authenticated`. Only the server's connection can call them.

| Function | Role |
|---|---|
| `create_checkout_order` | Validates items against live prices (`PRICE_CHANGED`), computes totals, creates the order, reserves stock; idempotent per key. |
| `reserve_order_stock` / `release_order_stock` / `confirm_order_stock` | Stock hold lifecycle (lock products in id order → no deadlocks). |
| `begin_payment_attempt` / `record_payment_session` / `fail_payment_attempt` | Retry support and attempt bookkeeping; refreshes the hold. |
| `finalize_payment` | The single place a payment outcome is applied. Idempotent per event; handles duplicate, amount mismatch (flags `refund_required`), late payment (re-reserve), sold-out-after-payment (cancel + flag), double payment, `failed` after `paid`. |
| `get_guest_order`, `claim_guest_orders` | Guest lookup by `(order_number, sha256(token))`; claim to an account after proven ownership. |
| `expire_reservations` | Releases expired holds; cancels unpaid orders after 24 h. Run by pg_cron every minute, lazily on checkout, and via the optional cron route. |
| `check_rate_limit` | Atomic window counter. |
| `advance_order_from_courier` (0012) | Moves a paid order with a booked consignment forward to the courier's stage, one recorded step at a time; never backwards, never a cancelled order. |
| `set_order_status` | Original guarded fulfilment transition; no caller (the admin panel uses `admin_set_order_status`). |
| `order_json`, `add_order_event` | Serialisation and timeline helpers. |

Later migrations add the staff functions (`admin_*`, `evaluate_promotion`), summarised in §11.

Lock order everywhere: **products (by id) → orders → payments → reservations**.

## 5. Key flows

### 5.1 Checkout (guest or registered)

1. Client builds a request (items by id/quantity, contact, address) and an **idempotency key** derived from basket + contact + address.
2. `POST /api/checkout`: rate limit per IP → zod validation → optional bearer verification → if no gateway is configured, **503 `PAYMENT_NOT_CONFIGURED` before anything is created** → `create_checkout_order` (order `pending_payment`, stock reserved) → `begin_payment_attempt` → gateway `createPaymentSession` → `record_payment_session`.
3. Response: order summary + `PaymentAction` (where the browser goes) + for guests a one-time tracking token (only its SHA-256 is stored).
4. The cart is **not** cleared here.

### 5.2 Payment confirmation

- **Webhook** (`/api/payments/webhook/[provider]`): read raw body → adapter verifies signature (constant-time) *before* parsing → `finalize_payment` → `payment_events` insert dedupes by `(provider, event_id)`.
- **Browser return** (`/checkout/return?order=…`): the page loads the order (RLS read for accounts, tracking-token lookup for guests) and polls every 2.5 s for up to 90 s while the payment is `pending`/`initiated`. It shows success only when the server-side record is placed (`isOrderPlaced`: paid and on the fulfilment timeline), then clears the cart; a paid but cancelled order shows a refund notice. Failed → Retry Payment.
- **`/api/payments/verify`**: for gateways that hand a signed proof back through the browser (e.g. Razorpay's `razorpay_signature`). It re-verifies with the adapter and applies the same idempotent `finalize_payment`; the redirect alone is never trusted.
- **Retry** (`/api/orders/retry-payment`): same order, new or resumed attempt, hold refreshed. Parallel retries cannot create two live attempts (partial unique index).

### 5.2a Hosting and connections (2026-12-02)

- Production: Vercel (functions in `bom1`, Mumbai) + Supabase Mumbai (`ap-south-1`) + Razorpay + Cloudflare (DNS; R2 images at `images.superwalls.in`, proxied; the site hosts `www.superwalls.in` and `superwalls.in` DNS-only, the apex redirecting to `www`).
- **Connection pooling:** the app's `pg` pool (`src/lib/server/db.ts`, max 5 per instance) must talk to Supabase's **transaction pooler (port 6543)** on Vercel. The session pooler allows only 15 clients in total; frozen serverless instances keep idle connections, so a handful of instances exhausted it (`EMAXCONNSESSION`) and broke every database-backed route while pages that fall back to the public API still looked fine. The app's SQL is transaction-safe (temp tables `on commit drop`, `pg_advisory_xact_lock`, `begin`/`commit` on one client, no named prepared statements), which is what makes 6543 possible. Migrations and verify scripts keep the session pooler (5432).
- `NEXT_PUBLIC_SITE_URL=https://www.superwalls.in` (return URLs and an extra allowed origin for admin mutations; the request's own origin is also accepted). Razorpay's webhook must use the `www` URL (the apex answers a redirect).

### 5.2b Storefront catalogue and performance (2026-12-02)

- Server pages read one cached catalogue (`src/lib/server/catalogue.ts`: `"use cache"`, tag `products`, `revalidate: 60`, direct `pg` read with the same `is_active` predicate as RLS, falling back to the service layer). Home grid, product page, metadata and the related row share it; admin ops that `revalidateTag("products")` now actually refresh it. Order-driven stock changes show after the entry refreshes (display only).
- Browser pages (cart, Buy Now) use `src/lib/services/products.ts`: shared in-flight request, 30 s memory, a saved snapshot (`sw-catalogue`, 6 h) shown immediately and refreshed in the background (`emitDataChange` when different), primed by the home page (`CatalogueSeed`). `CartHydrator` only fetches when the cart has items and after idle.
- Phone layout: on phones the home page hides the "Our Products" heading (kept for screen readers) and the category chips, and the hero/banners are shorter so products show on load. Stacked button pairs use `w-full sm:flex-1` (a bare `flex-1` collapses height in a column). `buttonVariants()` used directly on links no longer loses the outline variant's border (the transparent border lives on the other variants, not the base class).
- Gallery and related row are native scroll-snap rows. Scrollers that contain absolutely positioned (`sr-only`) descendants must be `relative`, or those descendants stretch the whole page sideways on small phones.
- Quantity on the product page is bound to the cart store: `addItem` for the first unit (`setQuantity` only updates existing lines), `setQuantity` after.

### 5.2c Admin session resilience (2026-12-02)

- Only a *definite* refusal from Supabase Auth ends an admin session. `authUserFromTokenStrict` (src/lib/server/auth.ts) returns null for 400/401/403/404/422 and otherwise retries once, then throws (the page shows a reload prompt); the proxy's `refresh` returns `invalid` (cookies cleared, back to the login) or `unavailable` (429/5xx/network/timeout after one retry: cookies kept, `503` reload message when the access token is missing or expired). Concurrent requests in one instance share one refresh (`inflightRefresh`). Both paths log `[admin-session] ...` so a recurrence is identifiable in the host's logs.
- Before this, any failed call to Supabase Auth (for example a stale connection on a cold serverless instance) was read as "signed out" and a failed refresh deleted both cookies.

### 5.3 Guest tracking and claim

- Identity without email (2026-12-02): checkout collects no email. A guest's `orders.customer_email` is the derived `<mobile>@guest.invalid` (`src/lib/guest-identity.ts`; `.invalid` is undeliverable), so the NOT NULL column, the coupon per-customer limit and the admin guest grouping keep working, keyed on the mobile number. The Razorpay prefill omits it. An optional valid `email` in the request is still accepted. Success rule on the client: `isOrderPlaced` = payment `paid` AND status on the fulfilment timeline; a paid-but-cancelled order shows a refund notice and never the confirmation. Claiming by verified email no longer matches new guest orders (the token path still works); a phone-based claim is the planned replacement.
- Checkout UI (2026-12-02): required fields are mobile, PIN code, city and state (`checkoutAddressSchema`, used by the form and by `POST /api/checkout`); name, house/flat, area and delivery instructions may be empty, a missing name is stored as "Customer". Saved addresses (table requires name, street, area) are created only when a name and street were typed. The page header (`MobileTopBar` + `CompactStepper`) shows progress; `CheckoutFlow` owns it and the step. On open, a stored pending-order record is checked against the server (`settlePendingCheckout`): placed empties the basket, cancelled/refunded is forgotten, only an order still awaiting payment shows the notice. "My Orders" shows paid/refunded orders plus the newest payable unpaid order.

- Tracking: `POST /api/orders/track` with order number + token (POST so the token never reaches URLs/logs; the shareable link carries it in the URL *fragment*). Per-IP limit only; wrong token and unknown order are indistinguishable.
- Claim: `POST /api/orders/claim` requires a signed-in user and either the secret token or a Supabase-**verified** email equal to the order's. The server reads `email_confirmed_at` from Supabase Auth and fails closed if the project auto-confirms emails. Claiming discards the token.

### 5.4 Inventory

`available = stock − stock_reserved`. Reserve at checkout, confirm on verified payment (deducts `stock`), release on failure/cancel/expiry. Hold length is `INVENTORY_RESERVATION_MINUTES` (default 30, range 5 to 1440).

## 6. API surface

| Route | Method | Purpose |
|---|---|---|
| `/api/checkout` | POST | Create/resume order and payment session |
| `/api/orders/retry-payment` | POST | Retry for an unpaid order |
| `/api/orders/track` | POST | Guest lookup |
| `/api/orders/track-shipment` | POST | Parcel status by order or tracking number; no personal data; rate limited (§7b) |
| `/api/orders/claim` | POST | Attach guest orders to the signed-in account |
| `/api/payments/verify` | POST | Server-side check of a browser-returned payment |
| `/api/payments/webhook/[provider]` | POST | Signed provider webhook |
| `/api/payments/razorpay/session` | POST | Key id, server amount and (for the order's owner) contact prefill for `/pay/razorpay`; 404 unless Razorpay is active |
| `/api/payments/sandbox/{session,complete}` | GET / POST | Dev-only fake gateway (404 in production) |
| `/api/cron/expire-reservations` | GET | Optional cron fallback, bearer `CRON_SECRET` |
| `/api/webhooks/whatsapp` | GET / POST | Meta's verification handshake and signed delivery receipts (§7a) |
| `/api/cron/whatsapp` | GET | Sends due queued messages, bearer `CRON_SECRET` |
| `/api/cron/dtdc` | GET | Asks DTDC about open shipments, bearer `CRON_SECRET` |
| `/api/coupons/validate` | POST | Cart preview of a coupon (server prices the cart; rate limited) |
| `/api/admin/auth/login`, `/api/admin/auth/logout` | POST | Staff session (httpOnly cookies) |
| `/api/admin/op/[name]` | POST | The single admin mutation dispatcher (see §11) |
| `/api/admin/upload` | POST | Image upload: permission + size + magic-byte checks, then a signed `PUT` to Cloudflare R2 (Supabase Storage with the admin's own token when R2 isn't configured); returns the public URL |
| `/api/admin/export/[kind]` | GET | CSV exports (orders, customers, sales, products, inventory, adjustments); permission-gated and audited |
| `/api/admin/export/orders-xlsx` | GET | Excel of the filtered orders for DTDC; `orders.export`, audited |
| `/api/admin/orders/[id]/documents/[kind]` | GET | `bill` or `label` PDF of a paid order; `orders.export`, audited |

Every handler goes through `handle()` in `src/lib/server/http.ts`: maps `ApiError`/SQL errors to stable `{ error: { code, message } }` JSON, re-throws Next control-flow errors with `unstable_rethrow`, never leaks internals.

## 7. Payment gateway abstraction

`src/lib/server/payments/types.ts` defines `PaymentGateway`: `createPaymentSession`, `resumePaymentSession`, `verifyPayment`, `handlePaymentWebhook`, `refundPayment`, plus `InvalidSignatureError`. `index.ts` registers adapters by `PAYMENT_PROVIDER` and exposes `applyPaymentEvent` (the bridge to `finalize_payment`). Adapter rules: integer paise; official signature verification over the raw body; stable `eventId`; secrets from server-only env.

**Razorpay** (`razorpay.ts`): `createPaymentSession` creates a Razorpay order (receipt = our payment id, automatic capture) and redirects to `/pay/razorpay`, which loads `checkout.js`. `verifyPayment` checks `HMAC(order_id|payment_id, key secret)`, fetches the payment, captures it if only authorised, and reports `paid` only when captured. `handlePaymentWebhook` checks `X-Razorpay-Signature` over the raw body with the webhook secret and maps `payment.captured` / `order.paid` to paid and `payment.failed` to failed. The `eventId` is `<event>:<payment id>` from the signed body (the event-id header is unsigned). `payment_events` stores a trimmed record without contact details. In production the adapter needs a live key and the webhook secret. `refundPayment` is not implemented.

The **sandbox** adapter (HMAC-SHA256 signed webhooks, local pay page) exists only so the full path can be tested; `isSandboxEnabled()` is false when `NODE_ENV=production`. To add a real provider, see README "Payment gateway setup".

## 7a. WhatsApp order messages

- **Queue.** An `after insert` trigger on `order_status_events` (migration 0011) adds a row to `whatsapp_messages` for `placed`, `shipped`, `out_for_delivery`, `delivered` and `cancelled`, only when `orders.whatsapp_opt_in` and `paid_at` are set and the gateway isn't the sandbox. `unique (order_id, notification_type)` is the duplicate guard. The trigger catches its own errors, so it can't roll back a payment or a status change. Payment and order functions are unchanged.
- **Recipient.** The row copies `orders.customer_phone`, which `startCheckout` sets from the mobile number entered with the delivery address (not the account profile). The dispatcher sends only to Indian mobile numbers.
- **Send.** `applyPaymentEvent` and the two admin order operations call `scheduleWhatsApp`, which uses Next's `after()`: nothing waits for Meta. Rows are claimed with `for update skip locked`. Temporary errors back off (1, 5, 30, 120 minutes, 5 attempts); permanent ones stop; a lost answer is marked failed, never resent automatically; rows older than 24 hours are skipped.
- **Guards.** Admin notification switches; outside `VERCEL_ENV=production` only `WHATSAPP_TEST_RECIPIENTS` are messaged (local and live share one database).
- **Receipts.** `/api/webhooks/whatsapp` checks `X-Hub-Signature-256` over the raw body and only moves a status forward.
- **Consent** is written after order creation by a separate, non-fatal update, so checkout works even before the migration is applied.
- **Templates.** [templates.ts](src/lib/server/whatsapp/templates.ts) maps each notification to a template by name, language and named variables. A message with a missing value or mapping is skipped, never sent incomplete; a shipped message without a consignment number and expected delivery is such a case (§7b).
- **Status (2026-12-05).** Deployed. Migration `0011` is applied and the five templates are approved. State and open steps: [handover.md](handover.md).

## 7b. DTDC courier

- **Data.** `shipments` (migration 0012): one row per order (the duplicate guard), RLS on, no browser grants. DTDC's raw replies are kept (truncated, key removed) because the API is undocumented.
- **Client.** `src/lib/server/dtdc/`: `https://pxapi.dtdc.in` with the `api-key` header; `consignment/softdata` (book), `consignment/track`, `consignment/cancel`. `DTDC_API` and `DTDC_LOGIN_ID` are server-only. The request shape follows community integrations, not official documentation.
- **Booking.** `applyPaymentEvent` calls `scheduleDtdcBooking` (`after()`). It books only when switched on, for a paid order less than 24 hours old that hasn't shipped and wasn't paid through the sandbox. The row is claimed before the call; automatic booking never touches an existing row; a lost answer is recorded as unclear. No COD field is ever sent, and pickup, weight and size only when the owner entered them.
- **Status.** `parseTracking` moves nothing unless a status word matches its list exactly; any return (RTO) blocks the update. `advance_order_from_courier()` moves a paid, non-cancelled order forwards one recorded step at a time, so the WhatsApp trigger queues the messages; a jump to delivered marks the older queued ones skipped. The only other path that moves orders is the admin's own status buttons.
- **Surface.** Server code, admin order card, Settings → DTDC courier, the cron route and, since 2026-12-07 (owner's decision, replacing "back-office only"), parcel status on `/track`. Saving a tracking number in the admin panel runs one status check.
- **Public lookup** (`public-tracking.ts`). Takes an order number or tracking number of a paid order, so DTDC is never asked about other parcels. Order numbers are guessable: the answer has no name, phone, address, items or amount, and only the event name, hub and time are read from DTDC's reply. The reply is fetched live (the stored one is the fallback); if the courier is ahead of the order and `autoStatus` is on, `syncShipment` runs in `after()`.
- **Messages.** The trigger still queues `out_for_delivery`; the dispatcher marks it skipped, so customers get confirmed, shipped, delivered (and cancelled).
- **Status (2026-12-05).** Deployed with both switches off. The first booking was refused (`WRONG_INPUT`: Destination Address Line 1 too short; DTDC answers HTTP 200 with the refusal in `data[0]`). A portal-made consignment tracks with `status` and `events[].type` (`softdata_upload`, `pickup_awaited`), no expected delivery field.
- **Guards.** Outside `VERCEL_ENV=production` DTDC is not called (local and live share one database). The WhatsApp dispatcher and the order page still work before migration 0012.

## 8. Client architecture

- **Service layer.** UI never talks to Supabase directly; it uses the `Repositories` interface (`services/contracts.ts`). `repositories.ts` is the single switch: with Supabase configured the real repositories (RLS reads), otherwise the demo catalog plus `unavailable*` stubs (there is no fake account or order store).
- **State.** Cart and Buy-Now are Zustand stores (cart persisted to `localStorage`, guarded against hydration mismatch; guest token refs and the pending-checkout note use `browser-storage.ts`, which is safe when storage is blocked); server data goes through `use-service-query`; session through `use-session` fed by `AuthSync`.
- **Checkout UI** keeps the three-step design: Delivery (guest/registered variants, saved-address picker) → Review (online-only, loading/failed states) → Return/Confirmation (verified outcome only).
- **Rendering.** Cache Components: static shell, with request-time data (`params`, `searchParams`, live stock) read behind `<Suspense>`; the home product grid streams so stock is fresh.
- **Search engines and blog.** Blog posts are code (`src/lib/blog`), prerendered at `/blog/[slug]`; `app/sitemap.ts` and `app/robots.ts` generate the crawler files; canonical links are set per page against `siteConfig.url`; structured data goes through `JsonLd` (Organization and WebSite on home, BlogPosting and breadcrumbs on posts). A new public page needs a canonical link and a sitemap entry.
- **Third-party tags.** Google Tag Manager is the only one, mounted once in the root layout ([google-tag-manager.tsx](src/components/common/google-tag-manager.tsx)), production builds only. It is not loaded on `/admin` (customer details), `/pay` (payment hand-off) or `/track`: a guest's secret tracking code arrives in that URL's fragment, which a tag could read and send on. Keep `/track` excluded, and apply the same rule to any new page that carries a secret in its address. Shop events come from one module ([analytics.ts](src/lib/analytics.ts)) in GA4 ecommerce shape, carry no personal data, and `purchase` follows `isOrderPlaced`.

### 8.1 Product images

Every storefront product picture goes through one component, `ProductImage` ([product-image.tsx](src/components/common/product-image.tsx)). Where it is served from depends on the stored URL:

| Source | Stored URL | How the storefront loads it |
|---|---|---|
| Demo catalog | `/products/*.svg` | From the app, unoptimised |
| Admin uploads | R2 (`https://images.superwalls.in/<folder>/<year>/<uuid>.<ext>`), or the Supabase bucket `catalog` without R2 credentials (§11) | Next.js image optimiser (`images.remotePatterns` in `next.config.ts`) |
| Imported catalog | `https://images.superwalls.in/products/catalog/<name>-<content hash>.<jpg or webp>` | Next.js image optimiser |
| Cloudinary (fallback, nothing stored there) | `res.cloudinary.com/<cloud>/image/upload/…f_auto,q_auto/…` | Straight from Cloudinary's CDN; a `next/image` loader ([cloudinary.ts](src/lib/cloudinary.ts)) adds `c_limit,w_<width>` |

Admin screens show all stored URLs unoptimised.

**Catalog import** ([catalog-import.mjs](scripts/catalog-import.mjs), run by hand, never by the app). It checks the files in `product images/` against [catalog-products.mjs](scripts/catalog-products.mjs), uploads each distinct file once, and only then writes categories and products in one transaction. Re-running refreshes product text, price and pictures; it never overwrites stock. With the R2 key pair set, [catalog-r2.mjs](scripts/catalog-r2.mjs) keeps square JPEGs byte for byte, converts other pictures to WebP (padding non-square ones with a softened continuation of their edges, using the `sharp` that Next.js installs), signs the `PUT` with the real body hash, names objects by content hash with immutable caching, and reads each one back from `R2_PUBLIC_URL` before the database step. Without R2 credentials it uses Cloudinary, as originally planned. The script writes straight to the database, outside the admin dispatcher (§11): no activity-log entry and no cache tag is expired, so cached readers such as the category chips catch up on their next 60-second revalidation.

The storefront crops product pictures to a square (`object-cover`), which is why the import pads other shapes. `R2_PUBLIC_URL` must be set when the app is built, because `next.config.ts` turns it into an allowed image host.

## 9. Security checklist (what is enforced where)

| Concern | Mechanism |
|---|---|
| Privileged credentials never in browser | No service-role key; DB URL is server-only; `server-only` import guard; build output scanned for secrets |
| Secrets out of version control | Values live only in the git-ignored `.env.local` and the host's environment; `.env.example` carries names only. The repository has been public (private since 2026-12-05), so tracked files must hold no credential or personal detail |
| Verified transport to DB | pg over TLS with pinned Supabase root CA, `rejectUnauthorized` stays on |
| Tamper-proof amounts | Server/DB recompute totals and compare to live prices; DB CHECK on totals |
| No overselling | `CHECK (stock_reserved <= stock)` + ordered row locks |
| Guest privacy | 256-bit token, hash only; no RLS policy matches guests; POST-only lookup; IP rate limit |
| Account takeover via email | Claim needs token or Supabase-verified email; fail-closed on auto-confirm |
| Webhook forgery/replay | Signature before parse, `UNIQUE (provider, event_id)` |
| Forged browser payment proof | Razorpay signature checked with the server-only key secret, then the payment is fetched from Razorpay before `finalize_payment` |
| Contact details on the pay page | `/api/payments/razorpay/session` returns the prefill only to the proven owner of the order |
| Test or half-configured gateway in production | Razorpay is active in production only with a `rzp_live_` key and the webhook secret; the sandbox is refused |
| Double submit / double pay | Idempotency key, one live attempt per order, idempotent `finalize_payment` |
| Abuse | DB-backed rate limits on checkout, retry, track, claim, verify |
| WhatsApp credentials and receipts | Token and app secret are server-only; webhook signature checked over the raw body; numbers are masked in logs |
| Unwanted or duplicate messages | Opt-in and paid order required; one row per order and type; only test numbers outside Vercel production |
| Order downloads | Same permissions and audit trail as exports. Excel cells are all text (nothing is evaluated as a formula); a bill needs a paid order, a label a paid order that isn't cancelled or refunded |
| Courier credentials and bookings | `DTDC_API` is server-only and removed from stored replies; admin actions need `orders.update` and are audited; one shipment row per order; DTDC is called only from Vercel production unless explicitly allowed |
| Wrong courier status | An exact list of status words; returns block the update; a customer can only look, never set a status |
| Public parcel lookup | Per-IP limits (15 a minute, 120 an hour); no personal data in the answer; DTDC asked only about numbers saved on paid orders |
| Image storage credentials | R2 key pair is server-only, scoped to one bucket; in the app only the permission-checked upload route uses it (the hand-run `catalog-r2` and `r2-verify` scripts also do); never `NEXT_PUBLIC_`. No browser CORS rule is needed |
| Cloudinary credentials | API key and secret are server-only and used by the import script alone; the app never reads them |
| Image URL integrity | `assertAllowedImageUrl` accepts only our R2 public prefix, the Supabase bucket prefix, our own Cloudinary cloud and bundled `/products/*`; rejects dot segments, query/fragment, backslashes, encoded slashes and look-alike hosts |

## 10. Verification

`npm run db:verify` (73 DB checks incl. a 12-way oversell race and RLS denials), `npm run api:verify` (100 HTTP checks at the last run, against `npm run dev` with the sandbox gateway and the demo products published, so it needs a database that still seeds them: the live one no longer does), `npm run admin:verify` (admin CMS: sessions and roles, every module, direct unauthorised calls, stock/coupon races, checkout enforcement, storefront synchronisation, content sanitisation, revenue correctness; 367 checks at the last full run, 2026-10-27, before the R2 checks were added), `npm run r2:verify` (live Cloudflare R2: signed upload, public delivery, anonymous writes refused; needs the `R2_*` variables; it uploads from a plain script, so it cannot see problems that only occur inside Next.js, such as the `411 MissingContentLength` fixed on 2026-12-02: also test `/api/admin/upload` itself), `npm run catalog:import -- --dry-run` (catalog files only; changes nothing), plus `typecheck`, `lint`, `build`. The database runs on Supabase in Mumbai (`ap-south-1`, moved from Tokyo on 2026-12-02; the app's Vercel functions run in `bom1`); the pooler allows 15 session connections, so run `db:verify` while the dev server is idle. In a real browser, only the Razorpay test payment (netbanking success and failure) and phone-sized headless views of the home, product and cart pages have been run; the other UI flows have not. The Razorpay checks are not yet in the repo, and `db:verify`, `api:verify` and `admin:verify` have not been run since the 2026-11-30 change to the image allow-list. None of the scripts covers DTDC: it was checked once on 2026-12-05 with a throwaway harness (in-memory Postgres, stand-in DTDC and Meta, 49 checks) and never against DTDC's booking route. The repository has no automated WhatsApp send test (`api:verify` only checks that the two routes refuse unsigned or unauthorised calls, and has not been run with them). Current results and known harness limits: [handover.md](handover.md).

## 11. Admin CMS (summary)

Full guide: [Admin-CMS.md](Admin-CMS.md). The panel is a second trust zone in the same app:

- **Identity & roles.** `admin_members` + `admin_role_permissions` (migration 0006). Sessions are httpOnly cookies set by `/api/admin/auth/login` after Supabase verifies the password and `admin_resolve_login` confirms the account is staff. Every request re-verifies the token and re-reads the member, so suspension is immediate. A trigger protects the last super admin; nobody edits their own access.
- **One mutation path.** `POST /api/admin/op/<name>` runs registered operations (`src/lib/server/admin/ops`): origin → session → permission → rate limit → zod → run → audit → `revalidateTag(tag, { expire: 0 })`. Reads are server components calling query modules that `assertCan`. The DB functions behind stock, order status/cancellation and team changes re-check permission themselves.
- **Money rules.** Revenue is defined once ([revenue.ts](src/lib/server/admin/revenue.ts)): verified-paid, not cancelled, net of refunds. The CMS has no way to set a payment status, start a payment or issue a refund; cancelling a paid order only flags `refund_required`.
- **Stock.** `inventory_movements` is an append-only ledger written by `admin_adjust_stock`, `confirm_order_stock` (sales) and `admin_cancel_order` (restock). Adjustments lock the product row and cannot drop stock below units reserved by open checkouts.
- **Promotions.** `evaluate_promotion` is the single authority, called by the cart preview and again, under a row lock on the coupon, inside `create_checkout_order`; a cancelled order frees its use. Delivery fee / threshold / minimum order / serviceable areas are read from `store_settings.delivery` by `startCheckout`.
- **Content.** `homepage_banners`, `cms_sections`, `cms_pages`, `faqs` and `store_settings` (public rows) feed cached, tagged readers; pages are Markdown rendered without raw HTML.
- **Audit.** `admin_activity_logs` is append-only (triggers reject update/delete/truncate), has no foreign keys, and redacts credential-like keys.
- **Files.** Admin uploads go through `POST /api/admin/upload` ([r2.ts](src/lib/server/r2.ts), [media.ts](src/lib/server/admin/media.ts)) to Cloudflare R2 when it is configured, otherwise to Supabase Storage. For R2 the server validates, signs an S3 `PUT` (SigV4 via `aws4fetch`, real body hash) with a server-only key and returns `R2_PUBLIC_URL/<folder>/<year>/<uuid>.<ext>`, which the admin forms save in Supabase. Keys are unique and objects immutable (`Cache-Control: immutable`), so nothing is overwritten or deleted. R2 is selected when `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` are set (then all five `R2_*` values are mandatory and uploads fail closed with `503 BACKEND_NOT_CONFIGURED`); otherwise the old path to the public Supabase bucket `catalog` (admin's own token, `catalog_staff_*` policies) is used. Legacy Supabase URLs stay valid. `next.config.ts` adds the `R2_PUBLIC_URL` host to `images.remotePatterns`. Trade-off: with R2 the upload route's permission check is the only write gate (Supabase Storage RLS used to be a second one). Nothing in the repo holds a service-role key. Plan and decisions: [prompts/r2-plan.md](prompts/r2-plan.md).
- **Storage provider: R2 (owner's choice, 2026-12-01).** Bucket `superwalls`, public through the custom domain `https://images.superwalls.in`. The choice is made purely by config, so Supabase Storage remains the fallback where the R2 credentials are blank. Because stored URLs are full public URLs, switching provider later never breaks existing images (both prefixes stay allowed), but moving old objects needs a copy-and-rewrite script.

## 12. Known limitations and extension points

- **Refunds** – cancelling a paid order flags it `refund_required`. The interface method exists, but the Razorpay adapter does not implement it; issuing the refund and setting `refunded_paise` / `refunded` status is not built.
- **Reconciliation** – none scheduled: a payment is recorded by the browser verification or the webhook.
- **Emails** (confirmation, tracking link) and **password reset** – not built; rely on Supabase Auth mail, which needs custom SMTP before launch.
- **Courier** – DTDC is built but no parcel has been followed through it (§7b): a short first address line is refused (not fixed), further required booking fields and later status words may need adjusting. No webhook; updates depend on the scheduled check.
- **WhatsApp retries** need a scheduler calling `/api/cron/whatsapp`, or the Retry button; none is configured.
- **Catalog and delivery settings** – the six real products were imported on 2026-12-01; the demo rows have since been deleted. Delivery rules come from `store_settings.delivery` (admin panel); `src/lib/config/commerce.ts` is only the fallback. There is no automatic discount, only coupons.
- **Rate limits** are per IP; behind a proxy confirm `clientIp()` reads the right header for the host.
- **Image delivery** – production should serve R2 through a custom domain (the `r2.dev` URL is rate-limited and meant for development). Moving to another domain later means rewriting the stored URLs. Uploaded objects are never deleted. R2 pictures are resized by the Next.js image optimiser (check the host's limits and pricing for it).
