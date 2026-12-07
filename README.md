# SuperWalls – mobile-first storefront

Storefront for **SuperWalls** (*Cleaner Homes, Happy Life*): a small, app-like shopping experience built with Next.js (App Router, Cache Components), TypeScript, Tailwind CSS v4, shadcn/ui and **Supabase** (Postgres, Auth, Row Level Security).

Two business decisions are final and shape everything below:

- **Checkout:** guest checkout **and** registered-customer checkout.
- **Payment:** **online only**. There is no Cash on Delivery.

> **Status (2026-12-03).** The shop is live at `https://www.superwalls.in` with Razorpay payments, six real products, a staff **Admin CMS** at `/admin` (see [Admin-CMS.md](Admin-CMS.md)), Google Tag Manager and a blog. Without a configured gateway, checkout says "online payment isn't set up yet" and creates no orders; nothing pretends a payment succeeded. Open items (legal pages, refunds, verification runs) are in [handover.md](handover.md).

## Documentation

| Doc | For |
|---|---|
| [README.md](README.md) | Using and running the project (this file) |
| [Architecture.md](Architecture.md) | How it is built: data model, flows, API, security, extension points |
| [Admin-CMS.md](Admin-CMS.md) | The staff admin panel: first-admin setup, roles, modules, revenue rules, testing |
| [handover.md](handover.md) | Current status, verification results, required human actions, next steps, gotchas |
| [CLAUDE.md](CLAUDE.md) / [AGENTS.md](AGENTS.md) | Rules and commands for AI coding agents and contributors |
| [prompts/](prompts) | Original product brief and the Supabase / payment amendment (the spec) |

## Quick start

```bash
npm install
cp .env.example .env.local     # fill in the Supabase values (see "Environment variables")
npm run db:migrate             # create / update the database schema
npm run dev                    # http://localhost:3000
```

Requires Node 20+ (developed on Node 24). Scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `db:migrate`, `db:verify`, `api:verify`, `admin:bootstrap`, `admin:verify`, `r2:verify`, `whatsapp:check`, `catalog:import`.

**Admin panel:** create your own account at `/signup`, confirm the email, then `npm run admin:bootstrap -- --email you@example.com` and sign in at `/admin/login`. Details in [Admin-CMS.md](Admin-CMS.md).

## Environment variables

See [.env.example](.env.example). Server-only values never carry a `NEXT_PUBLIC_` prefix and never reach the browser.

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | Project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | Publishable (formerly "anon") key. Can only do what RLS allows. |
| `SUPABASE_DB_URL` | **server** | Postgres connection (use the IPv4 *Session pooler* string, URL-encode the password). Used by route handlers and `scripts/db-*.mjs`. |
| `NEXT_PUBLIC_SITE_URL` | public | Origin for payment return URLs. Defaults to the request origin. |
| `PAYMENT_PROVIDER` | server | Selects the gateway adapter (`razorpay`, or `sandbox` locally). **Empty = payments not configured.** |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | **server** | Razorpay API key pair and webhook signing secret (see "Payment gateway setup"). Only the key id is ever sent to the browser. |
| `INVENTORY_RESERVATION_MINUTES` | server | How long stock is held for an unpaid order (default 30, range 5 to 1440). |
| `PAYMENT_SANDBOX_WEBHOOK_SECRET` | server | Local testing only (see "Sandbox gateway"). |
| `CRON_SECRET` | server | Optional bearer secret for the HTTP cron fallback. |
| `NEXT_PUBLIC_WHATSAPP_NUMBER`, `NEXT_PUBLIC_SUPPORT_EMAIL` | public | Fallback support links. The values saved in **Settings → Contact** in the admin panel take priority. |
| `R2_ENDPOINT`, `R2_BUCKET` | server | Cloudflare R2 S3 endpoint (`https://<account-id>.r2.cloudflarestorage.com`) and bucket name. Not secret. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | **server** | R2 S3 API token (Object Read & Write, limited to the one bucket). Setting either turns R2 uploads on; then all five R2 values are required. |
| `R2_PUBLIC_URL` | server | Public base URL of the bucket (custom domain, or the `r2.dev` URL for development). Decides which image URLs are accepted and shown. |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_API_VERSION` | **server** | Meta WhatsApp Cloud API (see "WhatsApp order messages"). The token is a secret. |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | **server** | Meta webhook signature and verification. |
| `WHATSAPP_TEST_RECIPIENTS` | server | Test numbers. Outside Vercel production only these are messaged; leave empty in production. |
| `DTDC_API`, `DTDC_LOGIN_ID` | **server** | DTDC API key and customer code (see "DTDC courier"). |
| `DTDC_ALLOW_NON_PRODUCTION` | server | `true` allows real DTDC calls outside Vercel production. Leave empty. |

No service-role key is used anywhere. Privileged work runs on the server's own Postgres connection (below), so there is nothing privileged to leak to the frontend.

## Media storage (Cloudflare R2)

Images uploaded in the admin panel (product images, category images, banners, the business logo) are stored in a Cloudflare R2 bucket (`superwalls`, served from `https://images.superwalls.in`); the resulting **public URL is saved in Supabase** in the existing columns (`products.images`, `categories.image_url`, `homepage_banners.*_image_url`, `store_settings` logo). Nothing in the database schema changed.

- **Flow:** admin browser → `POST /api/admin/upload` (same-origin, permission, rate limit, size and real-image-bytes checks) → server signs an S3 `PUT` to R2 with the server-only key → the route returns `{ url }` → the admin form saves that URL through the normal product/category/banner operations, which only accept URLs on our own storage.
- **Setup:** create an **S3 API token** (Cloudflare → R2 → Manage API tokens; *Object Read & Write*, restricted to the bucket), enable public access for the bucket (a custom domain for production, `r2.dev` only for development), then put the five `R2_*` values in `.env.local` (never in chat or git) and restart the dev server. Run `npm run r2:verify`.
- **Fallback and legacy:** with no R2 credentials, uploads keep going to the Supabase Storage bucket `catalog`. URLs that already point at that bucket remain valid, so nothing has to be migrated.
- **No CORS setup is needed:** uploads are server to R2, and the storefront loads images through `next/image`.
- Uploaded objects are immutable (`Cache-Control: public, max-age=31536000, immutable`, unique keys) and are never deleted by the app.

## WhatsApp order messages

Customers who leave the box "Send me order updates from SuperWalls on WhatsApp" ticked (ticked by default, on the review step) can receive: order confirmed, shipped, delivered and cancelled, for **paid** orders only (no out-for-delivery message since 2026-12-07). Messages go to the **mobile number entered at checkout** with the delivery address, for guests and signed-in customers alike (not a profile number); only Indian mobile numbers are sent to.

**Status (2026-12-05): messages are being accepted by Meta; delivery receipts have not been seen.** The code is deployed. Migration `0011` is applied, and the five templates mapped in [templates.ts](src/lib/server/whatsapp/templates.ts) are approved by Meta. The switches in **Settings → Notifications** (all off at first) are on. Still needed: set up or check the Meta webhook, which records delivery and read receipts. The **shipped** message needs a consignment number and an expected delivery from the DTDC shipment (see "DTDC courier"); without them it is skipped, never guessed.

- `npm run whatsapp:check` (read-only, sends nothing) shows the number, webhook subscription and templates of the configured account. A number can only send the templates of **its own** WhatsApp Business Account.
- The admin order page lists each message (status, time, failure reason, Meta id) with **Retry** for failed or unsent ones.
- Temporary failures retry with backoff. Retries need `GET /api/cron/whatsapp` (bearer `CRON_SECRET`) called every few minutes by a scheduler, or the Retry button.
- Delivery and read receipts arrive at `/api/webhooks/whatsapp`. Configure it in Meta only after deploying.
- Setup, open items and the test procedure: [prompts/metawhatsapp-plan.md](prompts/metawhatsapp-plan.md).

## Google Tag Manager

The shop loads the Tag Manager container set as `gtmId` in [src/lib/config/site.ts](src/lib/config/site.ts) (a public id, no environment variable). It loads in production builds only (so not under `npm run dev`), and never on `/admin`, `/pay` or `/track` ([google-tag-manager.tsx](src/components/common/google-tag-manager.tsx)). Add analytics and ad tags inside Tag Manager, not in the code: a GA4 "Google tag" there needs no extra `gtag.js` snippet.

**Shop events** ([analytics.ts](src/lib/analytics.ts)) go to the data layer in GA4's ecommerce format, in INR: `view_item`, `add_to_cart`, `remove_from_cart`, `view_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info` (order created, leaving for payment) and `purchase`. To send them to GA4, add in Tag Manager a **GA4 Event** tag with event name `{{Event}}` and "Send Ecommerce data" from the Data Layer, on a **Custom Event** trigger with regex matching: `view_item|add_to_cart|remove_from_cart|view_cart|begin_checkout|add_shipping_info|add_payment_info|purchase`.

- `purchase` is sent only when the server reports the order placed (`isOrderPlaced`), once per order per device. Its `value` is items minus discount; delivery is in `shipping`.
- It is sent from the confirmation page, so a buyer who never returns there (or blocks tags) is not counted. The admin panel stays the record of sales.
- No name, mobile number, address or tracking code is ever put in an event.

Anyone who can publish in the container can run scripts on the shop, checkout included, so limit who has that access.

## Blog and search engines

- **Blog:** `/blog` and `/blog/<slug>`. Posts are files in [src/lib/blog/posts/](src/lib/blog/posts/), listed in [src/lib/blog/index.ts](src/lib/blog/index.ts); adding or editing one needs a deploy (there is no admin screen). The body is Markdown without images or tables. State only product facts that the packaging or listings support.
- **`/sitemap.xml`** ([sitemap.ts](src/app/sitemap.ts)): home, help, blog, published products and published CMS pages. **`/robots.txt`** ([robots.ts](src/app/robots.ts)) keeps crawlers off account, cart, checkout and admin pages.
- The public address used in canonical links and structured data is `siteConfig.url`. Brand markup is on the home page; its `sameAs` list comes from the footer's social links.
- Connecting Search Console and Analytics: [prompts/google_setup_guide.md](prompts/google_setup_guide.md).

## Catalog import

The real products and their pictures are imported from the `product images/` folder (folder name = price in rupees; names and text in [scripts/catalog-products.mjs](scripts/catalog-products.mjs), plan in [prompts/r2-catalog-plan.md](prompts/r2-catalog-plan.md)).

```bash
npm run catalog:import -- --dry-run                    # check the files; changes nothing
npm run catalog:import -- --stock 100 --hide-demo      # upload and create/update the products
```

Pictures go to Cloudflare R2 when the `R2_*` key pair is set (the same switch as admin uploads), under `products/catalog/`. Square JPEGs are uploaded as they are; other pictures become WebP and non-square ones are padded to square. Every picture is read back from `R2_PUBLIC_URL` before the database changes. The storefront resizes them with the Next.js image optimiser, so `R2_PUBLIC_URL` must be set where the app is built.

Without R2 credentials the script uses Cloudinary instead (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`; the app itself uses only the cloud name).

Re-running refreshes pictures, text and prices (overwriting admin-panel edits to them) and never overwrites stock.

## Order downloads (admin)

**Not deployed yet.** Needs the `orders.export` permission; every download is audit-logged.

- **Orders → Download Excel:** all orders matching the filters, with the columns of DTDC's Plugin Orders screen plus receiver, address, items and value. DTDC's upload format is not known, so it may need changing. Filter to Paid and Placed before using it for shipping.
- **A paid order → Downloads:** **Bill (PDF)** and **Delivery address (PDF)** (A6 label; not for cancelled or refunded orders). Seller address and contacts come from **Settings**; the bill is not a GST tax invoice. The PDFs print Latin text only and say when something could not be printed.

## DTDC courier

**Status (2026-12-05): deployed, migration `0012` applied, switches off.** The first booking was refused by DTDC because the first address line was too short (a bare door number); that is not fixed yet. A consignment made in DTDC's portal can be tracked by typing its number on the order; statuses after pickup have not been seen. Customers can follow their parcel on `/track` (added and deployed 2026-12-07). DTDC's API is not publicly documented; the request shape comes from community integrations. Orders cannot be sent to the portal's Plugin Orders list (no way to do that was found). Plan and test steps: [prompts/dtdc-plan.md](prompts/dtdc-plan.md).

- **Booking:** after a verified payment (when switched on), or with **Book with DTDC** on the admin order page. The delivery address, order number and order value are sent; pickup address, weight and size only if entered in **Settings → DTDC**. If DTDC refuses, its reason is shown; a consignment number can also be typed by hand. A failed automatic booking is never retried automatically.
- **Tracking:** **Check DTDC status** on the order, or `GET /api/cron/dtdc` (bearer `CRON_SECRET`) for all open shipments. Recognised statuses move a paid order to shipped, out for delivery or delivered, which queues the WhatsApp messages. Unrecognised ones and returns change nothing; DTDC's last reply is shown on the order.
- **Tracking number:** on a paid order, **Save and start tracking** stores it and asks DTDC at once.
- **Customer lookup (`/track`):** order number or tracking number shows Confirmed → Shipped → Delivered and DTDC's journey (event, hub, time). No name, phone, address, items or amount, because order numbers can be guessed. DTDC is asked only about numbers saved on paid orders. A lookup also moves the order if DTDC is ahead and automatic updates are on. Plan: [prompts/dtdc-tracking-plan.md](prompts/dtdc-tracking-plan.md).
- **Schedule:** [vercel.json](vercel.json) runs the check once a day (the Hobby plan's limit). For updates within minutes, have a scheduler call the route every 15 minutes.
- **Safety:** both switches start off; only the live site calls DTDC; sandbox payments are never booked. Cancelling an order does not cancel the consignment: use **Cancel booking**.
- The Privacy page should say that name, mobile number and address are shared with DTDC.

## Routes

| Route | Description |
|---|---|
| `/` | Storefront: hero or banners, category filter, featured + product grid (streamed, fresh stock), CMS-managed sections and footer |
| `/products/[id]` | Product details with quantity selector |
| `/cart`, `/checkout`, `/buy` | Cart, whole-cart checkout, and single-product **Buy Now** checkout |
| `/checkout/return?order=SW-…` | **Step 3.** Confirms the payment *with the server*; shows pending / failed (Retry Payment) / success |
| `/orders`, `/orders/[orderNumber]` | Order history and details (RLS for accounts, tracking tokens for guests) |
| `/track` | Parcel status by order or tracking number; full order details with order number + tracking code |
| `/login`, `/signup`, `/profile` | Auth, saved addresses, profile |
| `/help`, `/privacy`, `/terms` | FAQ (from the admin panel) and legal pages (built-in text until staff publish their own) |
| `/blog`, `/blog/[slug]` | Blog posts (kept in the code) |
| `/sitemap.xml`, `/robots.txt` | Files for search engines |
| `/about`, `/contact`, `/shipping`, `/refund-policy` | Pages that exist once staff publish them in the admin panel (404 until then) |
| `/admin/*` | **Staff only.** Dashboard, products, categories, orders, customers, inventory, promotions, content, pages, FAQs, reports, settings, team, activity log. Not linked from the storefront, `noindex`, and protected by its own login |
| `/pay/razorpay` | Opens Razorpay's checkout for an order the server created |
| `/pay/sandbox` | **Dev-only** fake gateway page (404 outside local testing) |
| `/api/*` | Trusted server operations (see "Backend operations") |

## Customer flows

### Guest checkout (no account)

1. Browse and add to cart.
2. **Step 1:** delivery details; only mobile, PIN code, city and state are required, and no email is asked (see "What checkout asks for").
3. **Step 2:** review items, address and the final amount (priced by the server), then pay online. A pre-ticked box here asks for WhatsApp order updates.
4. The server creates a *pending-payment* order, holds the stock, opens a gateway session; the browser goes to the gateway.
5. **Step 3:** after the gateway, `/checkout/return` asks the server for the order. Success is shown **only when the server reports the payment as verified**.

The response to a guest checkout contains a one-time **tracking token**. The browser keeps it in `localStorage` and the confirmation page offers a private tracking link (`/track?o=SW-…#t=<token>`). The token travels in the URL *fragment* (never sent to servers or Referer headers) and is POSTed, not put in a query string.

### Registered checkout

Sign up / log in (Supabase Auth, email + password, email verification on). At checkout the name, mobile and saved addresses are prefilled, the order keeps the account's email (nothing is asked), and a saved-address picker is shown. Order history is read straight from Postgres under RLS.

### Product page, cart and speed

The product page has a swipeable gallery (native scroll-snap), a "You may also like" swipe row, and a quantity selector that **is** the cart: + adds, - removes, 0 takes the product out, instantly and with no toast. The cart stepper also reaches 0 (with Undo). The storefront catalogue shown on the home page, product page and related row is cached for about a minute (tag `products`, refreshed at once by admin edits), so stock can look up to a minute old; checkout still checks real stock. Judge speed on `npm run build && npm start`, not `npm run dev` (which compiles pages on demand).

### What checkout asks for

Only four things are required: **mobile number, PIN code, city and state**. Name, house/street, area and delivery instructions may be left empty (the form does not label them "optional"); a missing name is stored as "Customer". **No email is collected**. The 1-2-3 progress sits in the page header. A leftover "you started a payment" notice is shown only while the server says that order still awaits payment; a paid or cancelled order is forgotten (and a paid one empties its basket). A guest is identified by the mobile number (the server stores a stable `<mobile>@guest.invalid` identity, which also drives the coupon "once per customer" rule and is never shown to the customer or sent to Razorpay). An order is **placed only when the server has verified the payment**; the status page and "My Orders" show success only for a paid order that reached `placed` or later. A paid order that was cancelled (sold out while paying) shows a refund notice instead. "My Orders" lists paid and refunded orders plus the newest unpaid one that can still be paid; failed and abandoned attempts are not listed.

### Account creation after a guest order

The confirmation page offers an optional account. Existing guest orders are attached to the account **only after ownership is proven**, never by email alone:

- the caller holds the order's secret tracking token (this device remembers it), **or**
- the account's email is **verified by Supabase** and equals the order's email. The server reads the verification state from Supabase Auth itself and treats emails as unverified if the project auto-confirms them.

Claiming drops the guest token, so the old tracking link stops working.

## Payment lifecycle

```
cart ─▶ POST /api/checkout ─▶ order(pending_payment) + stock reserved ─▶ payment attempt + gateway session
                                                                              │
                          customer pays on the gateway ◀──────────────────────┘
                                         │
              gateway ──signed webhook──▶ POST /api/payments/webhook/<provider>
                                         │  verify signature over the RAW body
                                         ▼
                          finalize_payment()  (one DB transaction, idempotent per event id)
                          paid   ─▶ order placed, payment paid, stock deducted
                          failed ─▶ payment failed, hold released, order stays retryable
                                         │
        browser lands on /checkout/return ─▶ asks the server ─▶ shows the verified outcome
```

- **Payment status:** `pending, initiated, paid, failed, cancelled, refunded, partially_refunded`.
- **Order (fulfilment) status:** `pending_payment, placed, confirmed, processing, shipped, out_for_delivery, delivered, cancelled`. Kept separate. An order becomes `placed` only inside `finalize_payment`.
- **A redirect or client callback never marks anything paid.** `/api/payments/verify` re-checks the provider signature server-side and then uses the same idempotent finalisation.
- **Failure:** no success page; the order and its cart are preserved; **Retry Payment** reuses the *same order* and opens a new (or resumes the live) attempt. The database allows at most one live attempt per order, so double-clicks and parallel retries cannot create duplicates.
- **Cart:** cleared only after the server shows the order as placed (verified paid, `isOrderPlaced`).
- **Idempotency:** checkout is keyed by a client key derived from basket + contact + address; the same key always resolves to the same order (and a different customer reusing a key is rejected).
- **Late / odd events** are handled in SQL: duplicate webhooks (no-op), wrong amount (never marks paid, flags `refund_required`), payment after expiry (re-reserves stock if possible), sold out meanwhile (order cancelled, `refund_required`), double payment (flagged), `failed` after `paid` (ignored).

### Inventory

`products.stock` is on-hand units and `products.stock_reserved` is units held by unpaid checkouts (available = difference). A hard `CHECK (stock_reserved <= stock)` makes overselling impossible even if application code is wrong. Reservations are taken atomically with the order (`SELECT … FOR UPDATE` in product-id order, so concurrent checkouts cannot deadlock), confirmed on verified payment, and released on failure, cancellation or expiry. Expiry runs every minute via `pg_cron` (migration 0005), lazily on every checkout, and via an optional `GET /api/cron/expire-reservations` (bearer `CRON_SECRET`). Unpaid orders with no hold are cancelled after 24 hours.

## Security model

- **Browser = publishable key + RLS only.** It can read active products, and read/edit *its own* profile and addresses, and read *its own* orders. It cannot insert/update/delete orders, change statuses, read payments, reservations, webhook events or token hashes, or call any SQL function.
- **Server = privileged Postgres connection** (`SUPABASE_DB_URL`) that calls `SECURITY DEFINER` functions whose `EXECUTE` is revoked from `anon`/`authenticated`. Verified TLS with the pinned Supabase root CA ([supabase/certs](supabase/certs)); `server-only` guards the modules.
- **Nothing the client sends is trusted:** prices, totals, delivery, discount, payment status and ownership are all computed or decided on the server; the database re-checks the subtotal against live prices (`PRICE_CHANGED`) and enforces `total = subtotal − discount + delivery`.
- **Guest orders:** a guest order has no owner and no RLS policy matches it, so it is reachable *only* through `get_guest_order(order_number, sha256(token))`. Tokens are 256-bit CSPRNG values; only the SHA-256 is stored; order numbers are not secrets. Tracking is POST-only, rate limited per IP, and "wrong token" is indistinguishable from "no such order". Responses contain no email, token hash or provider ids. A DB constraint enforces `registered ⇒ owner and no token; guest ⇒ token and no owner`.
- **Webhooks:** signature verified over the raw body with a constant-time compare *before* parsing; unknown providers 404; events are recorded in `payment_events` with `UNIQUE (provider, event_id)` so replays are no-ops.
- **Rate limits** (DB-backed, so they hold across serverless instances): checkout, retry, tracking, claim, verify.
- **Auth:** the server never decodes tokens itself; it asks Supabase Auth to verify the bearer token.
- **Image storage:** the R2 write key is server-only and scoped to one bucket; in the app, the only code path that uses it is the permission-checked admin upload route (audited); the hand-run catalog import and `r2:verify` scripts use it too. Image references saved in the database must start with our own public storage prefix (no foreign hosts, traversal, query strings or encoded slashes).
- `next build` output was scanned: no DB URL, password, webhook secret or "service_role" string appears in client bundles.

## Backend operations

| Operation | Where |
|---|---|
| Guest + registered order creation, price & stock check, reservation | `POST /api/checkout` → `create_checkout_order` |
| Payment session | `beginPayment()` → gateway adapter `createPaymentSession` → `record_payment_session` |
| Retry | `POST /api/orders/retry-payment` → `begin_payment_attempt` |
| Verification / webhook | `POST /api/payments/verify`, `POST /api/payments/webhook/[provider]` → `finalize_payment` |
| WhatsApp messages | database trigger → `whatsapp_messages` → sent after the response; receipts at `/api/webhooks/whatsapp`, retries at `GET /api/cron/whatsapp` (see "WhatsApp order messages") |
| Guest tracking | `POST /api/orders/track` → `get_guest_order` |
| Guest → account | `POST /api/orders/claim` → `claim_guest_orders` |
| DTDC | booking after a verified payment or from the admin order page; tracking from the order page and `GET /api/cron/dtdc` (see "DTDC courier") |
| Expiry | `expire_reservations` (pg_cron, lazy, `GET /api/cron/expire-reservations`) |

Schema and functions live in [supabase/migrations](supabase/migrations) (`0001` tables, `0002` RLS, `0003` functions, `0004` demo catalog seed (skipped once the database has real products), `0005` cron, `0006` admin access + audit log, `0007` catalog / stock ledger / image bucket, `0008` order admin + promotions, `0009` store settings, `0010` storefront content, `0011` WhatsApp, `0012` DTDC shipments). `npm run db:migrate` applies them all; they are idempotent.

Coupons: `POST /api/coupons/validate` previews a code for a cart; `create_checkout_order` re-validates it under a lock and stores the discount. Delivery rules (fee, free-delivery threshold, minimum order, serviceable PIN codes/cities) come from the database (`store_settings.delivery`, edited in the admin panel), not from code.

## Payment gateway setup (Razorpay)

Razorpay Standard Checkout is wired in ([razorpay.ts](src/lib/server/payments/razorpay.ts), plan in [prompts/razorpay-plan.md](prompts/razorpay-plan.md)). Set `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`.

1. Checkout creates our order, then a Razorpay order for the server-computed amount (automatic capture).
2. The browser goes to `/pay/razorpay`, which opens Razorpay's checkout.
3. The signed result is posted to `/api/payments/verify`; the server checks the signature, reads the payment from Razorpay and only then finalises.
4. Razorpay also calls `/api/payments/webhook/razorpay`, so a payment is recorded even if the customer closes the tab.

**Going live:** finish Razorpay account activation and website verification; put the live values and `NEXT_PUBLIC_SITE_URL` in the hosting environment; in the dashboard (live mode) add a webhook to `https://<your-domain>/api/payments/webhook/razorpay` for `payment.captured`, `payment.failed` and `order.paid` with the same webhook secret; make one small real payment and refund it from the dashboard.

- With `NODE_ENV=production` the gateway is refused (`503 PAYMENT_NOT_CONFIGURED`) unless the key id starts with `rzp_live_` **and** the webhook secret is set. A deployed build with test keys therefore takes no orders.
- Webhooks cannot reach `localhost`. Locally, the browser verification path confirms payments.
- Refunds are not built: issue them from the Razorpay dashboard.

To add another provider, implement `PaymentGateway` ([types.ts](src/lib/server/payments/types.ts)) and register it in [index.ts](src/lib/server/payments/index.ts): verify the official signature, return a stable `eventId`, use integer paise, keep secrets server-only.

### Sandbox gateway (local testing only)

`PAYMENT_PROVIDER=sandbox` (with `PAYMENT_SANDBOX_WEBHOOK_SECRET`) enables a fake gateway so the whole flow can be exercised locally: a `/pay/sandbox` page with "success / fail / cancel" buttons that makes the *server* sign and verify a webhook through the same code path as a real provider. It moves no money and is **refused when `NODE_ENV=production`** (verified: a production build returns `503` and 404s the sandbox routes even with the variable set). Do not set it in deployed environments.

## Supabase dashboard settings to confirm

- **Auth → URL Configuration:** set the Site URL and add your redirect URLs (e.g. `https://<domain>/login`) so email-verification links return to the app.
- **Auth → Email:** keep *Confirm email* **on** (the guest-claim-by-verified-email rule depends on it). The built-in mailer is heavily rate limited; configure custom SMTP before launch.
- **Database → Extensions:** `pg_cron` (enabled by migration 0005 when permitted).

## Verification performed

| Command | What it proves |
|---|---|
| `npm run db:verify` | 73 database checks: 12-way oversell race, idempotency, expiry, webhook replay, amount mismatch, late payments, guest isolation, claim rules, RLS and privilege denials for owner / other user / anonymous |
| `npm run api:verify` (needs `npm run dev`) | End-to-end checks against the running app (100 at the last run; newer checks have not been run): guest + registered checkout, validation and tampering, token isolation, rate limiting, failed payment → retry → success, forged callbacks, duplicate/forged/tampered webhooks, inventory over HTTP, RLS via PostgREST as a real signed-in user, claims, cron auth |
| `npm run admin:verify` (needs `npm run dev`) | Checks on the admin CMS (367 at the last full run, 2026-10-27): sign-in and roles, every module, unauthorised API calls, validation, stock and coupon races, checkout enforcement, storefront sync, content sanitisation, revenue correctness |
| `npm run typecheck`, `npm run lint`, `npm run build` | Clean |

Covers the 17 acceptance scenarios. **Not covered by these scripts:** browser UI flows. `api:verify` runs on the sandbox gateway, so set `PAYMENT_PROVIDER=sandbox` for it. It also buys the demo products, which the current database no longer has: run it against a separate database without real products. The Razorpay path was checked separately with test keys on 2026-11-30 (see [handover.md](handover.md) §10).

## Not built yet

(Status, owners of each action and a prioritised plan are in [handover.md](handover.md).)

**Refunds** (the interface and `refund_required` flags exist; the admin panel flags cancelled paid orders but cannot refund them); transactional emails; no parcel has yet been followed through the DTDC connection (see "DTDC courier"), and WhatsApp delivery receipts have not been seen (see "WhatsApp order messages"); password reset UI. The real policy pages still have to be written and published in the admin panel.

## Brand assets

`public/brand/` holds crops of the supplied logo (`reference/logo.jpeg`). The source is a 720 px JPEG, so crops are slightly soft at large sizes; supply a vector or transparent PNG when available. Brand colours (blue ≈ `#0654B4`, yellow ≈ `#FCC000`) live in `src/app/globals.css`.
