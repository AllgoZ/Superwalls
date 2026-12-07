# SuperWalls – Handover

**Last updated:** 2026-12-07 · **Branch:** `main` · **Commits:** everything up to customer parcel tracking (`f7b09fd`) is pushed to `origin/main` and deployed. **Not committed or deployed:** the admin order downloads (Excel, bill and address PDFs); the owner asked on 2026-12-05 not to put them live. A Next.js upgrade waits on an unmerged branch (§4 item 8). The `product images/` folder (about 21 MB) is **not** in git, so keep a copy: it is needed to re-run the import. No secrets are in tracked files.

## Current status (2026-12-07)

### Parcel tracking for customers (built and deployed 2026-12-07, `f7b09fd`: **not yet used on a real order**)

- **Asked by the owner:** add a tracking number per order and start tracking on save; WhatsApp only for confirmed, shipped, delivered; customers look up their parcel on `/track` by order or tracking number. This replaces the 2026-12-05 "DTDC is back-office only" decision. Plan: [prompts/dtdc-tracking-plan.md](prompts/dtdc-tracking-plan.md).
- **Built:** **Save and start tracking** on the admin order page; `intransittohub` and `booked_at_hub` read as shipped; out-for-delivery message skipped (cancellation message unchanged); `POST /api/orders/track-shipment` and the new lookup on `/track` (the private-link lookup is unchanged). No migration, variable or package.
- **Checked:** typecheck, lint, build; 32 checks of the real server code against an in-memory Postgres (all migrations but `0005`) with stand-in DTDC and Meta (throwaway harness, not in the repository); `/track` at 280, 360 and 768 px with the API faked; one read-only DTDC call for a real consignment, which now parses as shipped. **Seen on the live site after the push:** `/track` shows the lookup; an unknown number gets 404 with the lookup's message; `/`, `/cart` and `/checkout` answer 200. The commit was also built on its own, without the order downloads. **Not checked:** the admin card in a signed-in browser; a real order's lookup on the live site; `db:verify`, `api:verify` (three checks added, never run), `admin:verify`. DTDC's words for out for delivery and delivered are still unseen.
- **To switch on:** Settings → DTDC courier: **Update orders automatically** and a **delivery estimate** (without it the shipped message is skipped); a scheduler for `/api/cron/dtdc` if daily is too slow.
- **Open choice for the owner:** anyone who guesses an order number sees that parcel's status, tracking number and hubs. Asking for the mobile number as well would close this.

### Admin order downloads (built 2026-12-05: **local only, not committed, not deployed**)

- **Orders → Download Excel:** every order matching the screen's filters. The 14 columns of DTDC's Plugin Orders screen, then receiver name and phone, address, state, items and order value. Fulfillment Id is always blank; SKU and Pickup Pincode are blank until entered; unpaid orders read `NOT PAID`, so filter to Paid + Placed before using it for shipping.
- **Paid order → Downloads:** a bill (A4) and a delivery address label (A6), headed SUPER HOME SOLUTIONS. No label for cancelled or refunded orders. The bill is **not** a GST tax invoice (no GSTIN or tax lines are known).
- **Code:** `src/lib/server/admin/documents/`, `src/app/api/admin/export/orders-xlsx`, `src/app/api/admin/orders/[id]/documents/[kind]`, `src/components/admin/order-documents.tsx`, two admin order pages, `pdf-lib` in `package.json`.
- **Checked:** typecheck, lint, build; signed-out requests get `401`; the code run against the live database read-only; sample PDFs with made-up data looked at. **Not checked:** a signed-in click-through; a DTDC upload (their upload format has not been seen); `db:verify`, `api:verify`, `admin:verify`.
- **Limits:** the PDFs print Latin text only (anything else shows `?` and a warning). The shop address is not entered in Settings, so the bill and label show none.

### DTDC courier (deployed 2026-12-05, `9bfd590`: **no parcel followed through the courier check yet**)

- **Built:** booking after payment and from the admin order page, tracking check (button and `/api/cron/dtdc`, daily in `vercel.json`), Settings → DTDC courier, `shipments` table, WhatsApp "shipped" now takes the consignment number. Details: README "DTDC courier", Architecture §7b, [prompts/dtdc-plan.md](prompts/dtdc-plan.md).
- **Owner decision:** DTDC is back-office only (server and admin panel). No DTDC buttons, fields or tracking numbers on customer pages. A customer's order status still moves to Shipped / Delivered as it does for a manual change.
- **Database:** only `0012` was run on the live database; order, product, stock and settings values were the same before and after, and browser roles have no access to `shipments`.
- **Seen on the live site after the push:** `/api/cron/dtdc` answers 401 without the secret, `/admin/settings/dtdc` redirects to the login, `/`, `/checkout` and `/track` answer 200.
- **Checked:** typecheck, lint, build; an isolated run (in-memory Postgres, stand-in DTDC and Meta, 49 checks, a throwaway harness not in the repository) of booking, tracking, order movement and messages. **Not checked:** `db:verify`, `api:verify`, `admin:verify`; the new admin screens in a browser. Real calls to DTDC since then are listed below; cancellation has never been called.
- **Key check (2026-12-05, read-only):** `https://pxapi.dtdc.in` with the `api-key` header accepts the key on the label and tracking routes (a wrong key gets 401).
- **First booking from the live admin: refused.** `WRONG_INPUT`, "The remaining characters are insufficient after removing non-ASCII characters for Destination Address Line 1". The first line held only a door number (2 characters); the area goes in line 2. Other orders have short first lines too. **Fix proposed, not made:** send door number and area together as line 1, and show DTDC's full message (the order card showed only `WRONG_INPUT`).
- **Consignment made by hand in the DTDC portal:** one `consignment/track` call (read-only) answered with `status` and `events[].type` / `event_time` (epoch ms): `softdata_upload`, then `pickup_awaited`. Service type `LITE` (our default is `B2C PRIORITY`). No expected delivery field was seen, and the customer reference number was empty. `parseTracking` rightly moves nothing on `pickup_awaited`. Statuses after pickup have not been seen.
- **Plugin Orders screen:** the owner wants paid orders to wait there before booking. No way for a custom site to add them was found: DTDC's two WordPress plugins (code read, not run) book directly through their own `/api/ecommerce/softdata`, and the owner's export of that list was an empty sheet. The Shopify app and DTDC's servers could not be inspected. Questions for DTDC were drafted for the owner; no reply is known.
- **Still unknown:** what else a booking needs once the address passes, whether a booking can be edited in the portal, when DTDC charges, whether pre-allotted numbers can be sent (`reference_number`), and the status words after pickup.
- **State of the live database (read 2026-12-05):** Settings → DTDC courier has not been saved (both switches off, service type still the default). Two orders carry a **hand-typed** consignment number; DTDC's status has not been checked for either. `DTDC_API` and `DTDC_LOGIN_ID` are evidently set on the live site, since the booking reached DTDC.
- **Next:** §4 item 14.

### Changed 2026-12-05

- **Database:** `db:migrate` ran on the live database (0001–0011, all ok). Migration `0011` was already in place before this run (function identical to the file, trigger on). Afterwards: six real products with unchanged stock, saved settings unchanged, no demo products, no WhatsApp rows, all notification switches off.
- **Demo products:** gone from the database (the activity log shows "Deleted 6 product(s)" on 2 and 3 December). Migration `0004` now seeds them only into a database without real products; before this, every `db:migrate` brought them back **published**. The fresh-database path of the new guard has not been run. Consequence: `api:verify` cannot run against this database (§7).
- **WhatsApp templates:** `npm run whatsapp:check` shows all five **approved**; names, languages and variables match `templates.ts`.
- **Recipient number:** confirmed in the code that messages go to the mobile number entered at checkout with the address; no change was needed.
- **Repository and deployment:** the owner made the repository **private** and reported that Vercel (free Hobby plan) blocked the deployment of the 2026-12-05 push. On Hobby, a private repository deploys only commits authored by the Hobby team's owner ([Vercel docs](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)). The owner changed a setting and asked for another push. To confirm a deployment: `/api/webhooks/whatsapp` answers 403 once the WhatsApp code is live, 404 before. A later check the same day found it live (webhook 403, cron route 401).
- **Checks before the push:** `typecheck`, `lint`, `build` clean; no `.env.local` value found in the committed additions.
- **First real send:** one `order_confirmed` with made-up test values went to the test number and Meta accepted it. It was sent by a throwaway script using `client.ts` and `templates.ts`, so at that point the trigger, dispatcher and webhook were untested (real-order sends came later that day, see the WhatsApp section); arrival on the phone is not confirmed here. A second one to a different test number was also accepted the same day.

**Live:** `https://www.superwalls.in` on Vercel (function region `bom1`), Supabase in Mumbai (`ap-south-1`), Razorpay with live keys, images on Cloudflare R2 (`https://images.superwalls.in`). The admin panel is live at `/admin/login` with one super admin.

**Seen on the live site on 2026-12-03:** the six real products; free delivery above ₹299 on the home page; `/sitemap.xml` (19 addresses, all answering 200) and `/robots.txt`. Still wrong or missing: Privacy and Terms show the built-in placeholder text, which calls the shop a demo that takes no payment; About, Contact, Shipping and Refund are not published (404); `super-sponge-2-pack` was back at ₹149 later that day.

### WhatsApp order messages (built 2026-12-03, deployed 2026-12-05: **sending; receipts not seen**)

- **Built:** opt-in box at checkout (pre-ticked, owner's choice), migration `0011`, queue trigger, Cloud API service, webhook, cron route, admin order card with retry, `npm run whatsapp:check`. Plan and test procedure: [prompts/metawhatsapp-plan.md](prompts/metawhatsapp-plan.md).
- **Checked:** `typecheck`, `lint`, `build`; 51 checks against an in-memory Postgres with all 11 migrations and a faked Meta (a throwaway harness, not in the repository); the checkbox at 360 and 280 px with every `/api/*` call faked. **Not run:** `db:verify`, `api:verify` (three new refusal checks added), `admin:verify`; at build time, no message from a real order.
- **Meta, seen on 2026-12-05:** the number is connected (quality green, limit tier 250); five templates (`order_confirmed`, `order_shipped`, `order_out_for_delivery`, `order_delivered`, `order_cancelled`; English, Utility) are mapped in `templates.ts` and **all approved**; no app is subscribed for webhooks yet. One test number is set in `.env.local`. Copies the owner made in a second account (no number) are unused.
- **What customers will see:** the sender is the number's registered display name, which is not "SuperWalls" (the message header says SuperWalls), and the confirmation writes the amount with ₹ after the number, as in the owner's wording. The out-for-delivery and cancelled texts were drafted here: the owner should read them.
- **Flaws in the approved wording:** `order_shipped` has no name variable (reads "Hello !") and its "Track Order" button opens plain `/track`, which needs a tracking code the message does not give; `order_cancelled` says "If you have already paid" although only paid orders are messaged. Editing a template needs re-approval, and adding the name needs one line in `templates.ts`. A blank name reads "Hello Customer !".
- **Live use (read 2026-12-05):** five messages for two paid orders are recorded `sent` (accepted by Meta): two confirmations, then shipped, out for delivery and delivered for one order that staff moved by hand after typing a number. No delivery or read receipt is recorded, so arrival is not confirmed (check the webhook, §4 item 13). All notification switches are on.
- **Next:** §4 items 13 and 14.

### Added 2026-12-03

- **Google Tag Manager** (`GTM-N9769SMB`), excluded on `/admin`, `/pay` and `/track` (README "Google Tag Manager"). The live site ships the loader. A headless run on a local production build showed it requested only on the intended pages.
- **Shop events** (view item through purchase) in `src/lib/analytics.ts`; checked in a headless browser with every `/api/*` call answered by the test (no order created): all fired as expected, `purchase` only for a placed order and not again on reload. Not checked: the Buy Now sheet's Add to Cart, the cart's remove/undo buttons, a real payment.
- **Blog and search engines:** `/blog` with ten posts, `/sitemap.xml`, `/robots.txt`, canonical links and structured data. On a local production build all 19 sitemap pages loaded with matching canonicals, 25 internal links resolved, and the blog did not scroll sideways at 280 and 360 px.
- **Google Analytics:** a property and web stream exist; GA4 reported "Data collection isn't active" and no data has been confirmed. The likely reason is that the Tag Manager container has no published Google tag (the container's contents have not been checked). Steps: [prompts/google_setup_guide.md](prompts/google_setup_guide.md).
- **Capacity test** (local report `prompts/load_test_report.md`, untracked): the live site was not load tested (Vercel allows that only on Enterprise). Checkout load is untested. Read the report's summary before launch (it includes a hosting plan decision).
- `typecheck`, `lint` and `build` were clean. `db:verify`, `api:verify` and `admin:verify` were not run (the only server-code change is a canonical link in `cms-page.tsx`).

### Added 2026-12-02

- **Database:** a new Supabase project in Mumbai replaced the Tokyo one (migrations 0001-0010 via `db:migrate`; the six real products imported at stock 100, demo products hidden). **Vercel must use the transaction pooler (port 6543) in `SUPABASE_DB_URL`.** The session pooler allows only 15 connections in total; frozen serverless instances held all of them and broke admin pages, checkout and tracking. Local scripts and `.env.local` stay on the session pooler (5432). The app's SQL uses only transaction-scoped features (temp tables with `on commit drop`, `pg_advisory_xact_lock`), so it works on both.
- **Checkout** asks only for mobile, PIN code, city and state (form order: name, mobile, PIN + city, house/flat, area, state with Tamil Nadu first, delivery instructions; nothing labelled "optional"). No email: a guest is `<mobile>@guest.invalid` (`src/lib/guest-identity.ts`), a missing name is "Customer". The 1-2-3 progress sits in the header. An order counts as placed only when the payment is verified (`isOrderPlaced`); paid-but-cancelled shows a refund notice. "My Orders" lists paid/refunded orders plus the newest payable unpaid one. A stale "you started a payment" notice is cleared by asking the server.
- **Razorpay:** the test-key failures were a dashboard behaviour (regenerating a key kills the previous pair at once; no IP whitelist, Vercel has no fixed IP). Production has live keys; the webhook (`https://www.superwalls.in/api/payments/webhook/razorpay`) answers `401 Invalid signature` to unsigned calls, i.e. it is active. The webhook secret in Razorpay must equal `RAZORPAY_WEBHOOK_SECRET` in Vercel (not verifiable from outside). Restart `npm run dev` after any `.env.local` change.
- **Storefront speed and phones:** one cached server catalogue (`getCatalogue`, tag `products`, 60 s) feeds home, product page and the related row; the browser keeps a saved catalogue snapshot for the cart. Swipe gallery, "You may also like" row, product-page quantity selector bound to the cart (0 removes), shorter hero and no heading/filter chips on phones, stacked buttons fixed (`w-full sm:flex-1`, outline buttons now show their border). See Architecture 5.2b.
- **Admin sessions:** only a definite refusal from Supabase Auth ends a session; transient failures retry and then show a reload prompt (Architecture 5.2c). Watch Vercel logs for `[admin-session]` lines.
- **Image uploads (R2):** the admin upload failed with "The image couldn't be saved" because the body was sent without `Content-Length` and R2 answers `411 MissingContentLength`; `putR2Object` now declares it. `r2:verify` runs outside Next and cannot see this, so test uploads through `/api/admin/upload`. The error now includes R2's short reason (`403 SignatureDoesNotMatch` wrong secret, `401 Unauthorized` wrong key id, `403 AccessDenied` wrong bucket or token scope, `could not reach storage` wrong endpoint). Verified end to end on 2026-12-02 (2.1 MB PNG through the route to R2, then set as primary of "Combo: 4 Film Rolls + 2 Free Sponges" through the live admin).

### Open

- **Tidy up:** `super-sponge-2-pack` (priced Rs 1 on 2026-12-02, back at Rs 149) still has in its gallery a duplicate test upload next to the original import picture.
- **Legal pages:** publish real Privacy, Terms, Shipping and Refund pages; the Privacy page should mention analytics and cookies.
- **Verify suites** not run since the database move and the later changes: `db:verify`, `api:verify`, `admin:verify` (`api:verify` needs the demo products and `PAYMENT_PROVIDER=sandbox`; they are gone from this database, see §7). The api-verify script gained email-free and minimal-address checks that have never been run.
- **Next.js 16.4.2 security advisory:** upgrading needs the owner's consent (§4 item 8).
- **Passwords:** rotate the admin and database passwords if not done yet (§4 items 1 and 2).
- **DTDC:** make the short-address fix, then follow one real parcel to delivery (§4 item 14).
- **Later work:** hide the `@guest.invalid` identity in the admin's email column; the claim-by-verified-email path no longer matches new guest orders (the token claim still works); refunds, emails, password-reset UI.
- Local audit and plan reports (`prompts/arch_*`, `prompts/cloudflarev1*`, `prompts/checkout_*`, `prompts/load_test_report.md`, `prompts/ux_perf_plan.md`) are deliberately untracked.

**Next thing to do:** the owner decides on the order downloads (go live or not) and the DTDC short-address fix; then follow one real parcel (§4 item 14) and set up the WhatsApp webhook (item 13). Then publish the legal pages, publish the Google tags and submit the sitemap, re-run the verify suites (§2 notes), and clear "Before launch" in §11.

Read order for a newcomer: [README.md](README.md) → [Architecture.md](Architecture.md) → [Admin-CMS.md](Admin-CMS.md) → this file. Agent rules: [CLAUDE.md](CLAUDE.md). The original spec is [prompts/supabase_integration.md](prompts/supabase_integration.md); the admin brief is [prompts/cms.md](prompts/cms.md) and its plan [prompts/cms-plan.md](prompts/cms-plan.md).

## 1. Where things stand

| Area | State |
|---|---|
| Storefront UI (home, product, cart, buy-now, help, legal, blog) | Done. Homepage banners/sections/footer, category filter, FAQs, contact details and legal pages are **managed from the admin panel**; blog posts are code |
| **Analytics** | Tag Manager and shop events are **live in the code**; publishing the tags inside Tag Manager and confirming data in GA4 are still to do |
| **Search engines** | Sitemap, robots.txt, canonical links, structured data and ten blog posts are **live**; Search Console setup is the owner's step |
| Supabase schema, RLS, SQL functions, pg_cron | **Done and applied** (migrations 0001–0012) |
| Guest + registered checkout (3-step design kept) | Done. Now also: coupon box in the review step, delivery rules from the database |
| Payment lifecycle, inventory reservation, guest tracking/claim, auth | Done, tested with the sandbox gateway |
| **Admin CMS** (`/admin`) | **Built**: login + roles, dashboard, products, categories, orders, customers, inventory, promotions, banners/sections/footer, pages, FAQs, reports + CSV, settings, team, activity log. See [Admin-CMS.md](Admin-CMS.md) |
| **Order downloads** | **Built, not committed or deployed:** Excel of filtered orders, bill and address PDFs (see Current status) |
| **Media storage: Cloudflare R2** | **Live.** Bucket `superwalls`, public at `https://images.superwalls.in`; `r2:verify` 13/13. An admin upload through `/api/admin/upload` to real R2 was verified on 2026-12-02 after fixing the missing `Content-Length`, including through the live admin (see Current status) |
| **Razorpay** | **Live keys and webhook configured on Vercel** (the webhook answers `401` to unsigned calls). Test keys work locally (§10). Do one small real order to confirm money flows |
| **Production hosting** | **Vercel (`bom1`) + Supabase Mumbai**, transaction pooler (port 6543) for the app; custom domain `www.superwalls.in` (apex redirects to www; Cloudflare DNS, DNS-only for the site, proxied for images) |
| **Admin panel on the live domain** | **Working** (`/admin/login`, one super admin). Session handling hardened against transient Supabase failures |
| **Phone UI and speed** | **Reworked 2026-12-02** (swipe gallery, related row, cart-bound quantity, shorter hero, cached catalogue); measured on a production build in a phone-sized headless browser |
| **Real catalog** | **Imported on 2026-12-01 (§11).** Six products in three categories, 12 pictures on R2, 100 units each; the six demo products have since been deleted |
| **Refunds** | **Not built.** Cancelling a paid order restocks it and flags the payment `refund_required`; nothing is refunded or claimed as refunded |
| **WhatsApp order messages** | Built, deployed, switches on; messages are being accepted by Meta, no receipts recorded (see Current status) |
| **DTDC courier** | Built and deployed, back-office only; switches off; first booking refused (short address line), hand-typed numbers in use (see Current status) |
| Transactional emails, password reset UI | **Not built** |
| Legal text, contact details, delivery settings | Delivery and contact details entered in the admin panel; **legal and policy pages not published** (Privacy and Terms still show demo text) |
| Browser end-to-end testing of the UI (storefront **and** admin) | **Mostly not done.** Browser runs so far: a Razorpay test payment, success and failure (§10), phone-sized headless screenshots of the home, product and cart pages (§11), and on 2026-12-03 headless checks of the shop events and the blog. Everything else was verified over HTTP; tablet layouts and the admin panel have not been eyeballed |

**Practical consequence today:** the live shop shows the six real products (6 published, 3 categories, 1 staff member; a few Razorpay test orders exist from 2026-12-02, so clear test data before launch). Locally (`PAYMENT_PROVIDER=razorpay`, test keys) checkout takes Razorpay test payments. A production build with test keys returns `503 PAYMENT_NOT_CONFIGURED` and creates nothing, by design.

## 2. Verification (2026-10-27)

This is the last full run of the whole chain. Later, partial runs are recorded in §9, §10 and §11. All of the table below ran against the **Supabase project of that time (Tokyo, ap-northeast-1; replaced by Mumbai on 2026-12-02)** with a clean database built only from `npm run db:migrate`:

| Command | Result |
|---|---|
| `npm run db:migrate` | All 10 migrations applied (7 s) |
| `npm run db:verify` | **73 passed, 0 failed** (storefront regression: oversell race, idempotency, payments, guest isolation, RLS) |
| `npm run api:verify` | **100 passed, 0 failed** (storefront API regression, including checkout with DB-driven delivery rules) |
| `npm run admin:verify` | **367 passed, 0 failed**: authentication, every role against every module, direct unauthorised calls, validation, concurrency (parallel stock removals, single-use coupon race), checkout enforcement, storefront sync, content sanitisation, revenue correctness |
| `npm run typecheck`, `npm run lint`, `npm run build` | Clean |
| CMS module on the **production server** (`next start`) | 106 passed (cache invalidation behaves the same as in dev) |
| Production-mode checks | Sandbox gateway 404, no DB URL / password / service-role string in client bundles |

Notes: the session pooler of the new project allows only 15 connections in total (the live site on the transaction pooler no longer competes for them), so run `db:verify` (it opens a dozen for its race test) while the dev server is idle or stopped. Earlier runs against the Sydney project took ~40 minutes because of network latency; on Tokyo the full chain takes minutes. Re-run these before relying on this table if more changes have landed.

**Since then:** on 2026-12-01 `typecheck`, `lint` and `build` were clean, `r2:verify` passed 13/13 and the catalog checks in §11 passed. `db:verify`, `api:verify` and `admin:verify` were last run (partly) on 2026-11-30 (§10), **before** the image allow-list in `media.ts` gained Cloudinary; they have not been run since.

For the WhatsApp change `typecheck`, `lint` and `build` are clean (2026-12-05); its migration is applied (2026-12-05), but `db:verify`, `api:verify` and `admin:verify` have not been run.

For the DTDC change `typecheck`, `lint` and `build` were clean and only `0012` was applied (2026-12-05); the three database-backed suites were not run, and none of them covers DTDC.

For the order downloads (2026-12-05) `typecheck`, `lint` and `build` were clean and the signed-out refusals were checked on a local production build; the database-backed suites were not run.

On 2026-12-03 `typecheck`, `lint` and `build` were clean for the Tag Manager and blog commits; the three database-backed suites were again not run.

## 3. Environment and accounts

- **Supabase project** (region ap-south-1, Mumbai, since 2026-12-02; the earlier Tokyo and Sydney projects were replaced). Values are in git-ignored `.env.local`; `.env.example` is a credential-free template. **No new environment variable was added by the admin CMS.**
- **Server DB access** is `SUPABASE_DB_URL`: locally the **IPv4 session pooler** (port 5432, needed by migrations and verify scripts); on **Vercel the transaction pooler** (port 6543, see Current status). TLS is verified against the pinned CA in `supabase/certs/`.
- **There is no usable service-role key** and the CMS deliberately does not need one: admin identity is a database table, all privileged writes run on the server's Postgres connection, and uploads use the server-only R2 key (in the Supabase Storage fallback, the admin's own token under Storage RLS).
- **Cloudflare R2** (bucket `superwalls`): all five `R2_*` values are set in `.env.local` and in Vercel Production, with `R2_PUBLIC_URL=https://images.superwalls.in`. All server-only (never `NEXT_PUBLIC_`). Secret: `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (mark Sensitive in Vercel). Plain config: `R2_PUBLIC_URL`, `R2_BUCKET`, `R2_ENDPOINT` (it carries the Cloudflare account id; Sensitive is optional). Paste raw values, no quotes.
- `.env.local` sets `PAYMENT_PROVIDER=razorpay` with a **test** key pair (`rzp_test_…`; no live key is in the file) and a locally generated `RAZORPAY_WEBHOOK_SECRET`, plus `PAYMENT_SANDBOX_WEBHOOK_SECRET` and `CRON_SECRET`. For `api:verify` / `admin:verify` set `PAYMENT_PROVIDER=sandbox` temporarily, then set it back. **Never use `sandbox` in a deployed environment.**
- **Cloudinary:** no values in `.env.local`; the three names in `.env.example` matter only for the unused fallback.
- **WhatsApp Cloud API:** `.env.local` has the `WHATSAPP_*` values (names in `.env.example`) for the account that holds the sending number; `WHATSAPP_TEST_RECIPIENTS` holds one test number, the only number this machine messages. Add them to Vercel when deploying (without test numbers); whether any are there already has not been checked.
- **DTDC:** `.env.local` has `DTDC_API` and `DTDC_LOGIN_ID` (server-only), and the live site evidently has them too (a booking from it reached DTDC). The live site is the only one that calls DTDC unless `DTDC_ALLOW_NON_PRODUCTION=true`; leave that unset.
- **Repository:** `AllgoZ/Superwalls` on GitHub, **private** (seen 2026-12-05; it was public before, and may be again). Keep credentials, personal addresses and account details out of tracked files.
- **A deployed environment needs** (names only; see `.env.example`): the two `NEXT_PUBLIC_SUPABASE_*` values, `SUPABASE_DB_URL`, `NEXT_PUBLIC_SITE_URL`, `PAYMENT_PROVIDER`, the three `RAZORPAY_*` values, the five `R2_*` values (`R2_PUBLIC_URL` must be present **at build time**, or product pictures won't load), `CRON_SECRET` for the cron routes, the `WHATSAPP_*` values for messages, and `DTDC_API` with `DTDC_LOGIN_ID` for the courier.
- There is one database: the Supabase project in `.env.local`. Verification and import scripts write to it.
- Ports 3000 and 3100 on this machine are used by other projects; run this app with `npm run dev -- --port 3457` and pass `BASE_URL=http://localhost:3457` to the verify scripts.

## 4. Actions required by a human

Numbers are kept stable because other sections refer to them. Most urgent: **1** and **2** (rotate passwords) and **9** (repository visibility), then **7** (before launch), **8** (security upgrade) and **3** (live payments).

0. **Cloudflare R2: live.** An upload from the live admin was verified on 2026-12-02. Rotate the S3 token if it was ever pasted into a chat.
1. **First super admin: done** (the account is listed in the admin panel under Settings → Team). **Rotate its password:** Supabase → Authentication → Users → reset password. Further staff: they sign up at `/signup`, then a super admin invites them under Settings → Team. To provision an admin on a fresh database see [Admin-CMS.md](Admin-CMS.md) §1.
2. **Rotate the database password** if not done since 2026-12-02. Then update `SUPABASE_DB_URL` in `.env.local` (session pooler, URL-encode special characters) **and** in Vercel (transaction pooler, port 6543), and redeploy.
3. **Razorpay is live** (keys and webhook set on Vercel). Still to confirm: one small real payment, refunded from the Razorpay dashboard (README "Payment gateway setup" and [prompts/razorpay-plan.md](prompts/razorpay-plan.md)).
4. **Supabase dashboard:** Auth → URL Configuration (Site URL + redirect URLs); keep **Confirm email ON** (guest-claim-by-verified-email and admin invitations both depend on it); configure **custom SMTP**; confirm `pg_cron` and job `superwalls-expire-reservations`.
5. In the admin panel: check the **store, contact, delivery** settings (delivery fee and minimum order included) and publish real **Privacy / Terms / Shipping / Refund** pages. Set the WhatsApp number in Settings → Contact (or `NEXT_PUBLIC_WHATSAPP_NUMBER`).
6. Review the pushed work and open a PR/branch flow if you want review before further changes (it was committed straight to `main` on request).
7. **Before launch** (§11): fix the misspelled roll labels in the ₹399 and ₹499 posters, confirm the stock figures, and enter real delivery settings.
8. **Approve the Next.js security upgrade.** The project is on 16.4.2; `npm audit` (2026-12-03) lists `next` 16.0.0 to 16.4.4 as affected, so go to 16.4.5 or later. It also reports advisories in other packages. **Done on a branch, not merged or pushed:** `upgrade/next-16.5.0` (`af629ab` moves to 16.5.0, `11b0d45` docs), in a separate Git worktree. `main` is still on 16.4.2. It was branched before the DTDC work, so merging may conflict in the docs, and `typecheck`, `lint` and `build` need running again after it.
9. **Repository visibility:** now private (2026-12-05), which restricts deployments on the Vercel Hobby plan (see Current status). If pushes stay blocked, the choices are making it public again or upgrading to Vercel Pro. Going private did not recall anything already copied.
10. **Connect Analytics and Search Console** ([prompts/google_setup_guide.md](prompts/google_setup_guide.md)): publish the Google tag and the shop-events tag in Tag Manager, verify the domain in Search Console and submit the sitemap.
11. **Read the ten blog posts** and confirm the product claims ([prompts/blog_plan.md](prompts/blog_plan.md)). They are already live.
12. **Decide the hosting plan** before launch (summary of the local report `prompts/load_test_report.md`).
13. **Finish WhatsApp messaging**, in this order (templates approved, migration `0011` applied and code deployed on 2026-12-05): confirm the `WHATSAPP_*` variables are in Vercel (and add a scheduler for `/api/cron/whatsapp`); set the webhook in Meta and subscribe the app to the account; add a payment method in WhatsApp Manager if none is set; give a test number and run the tests; the Settings → Notifications switches are on (2026-12-05); say in the Privacy page that the mobile number is shared with Meta. Steps: [prompts/metawhatsapp-plan.md](prompts/metawhatsapp-plan.md).
14. **Finish testing DTDC** with one real parcel (the Vercel variables are in place):
    1. Make the short-address fix (see Current status), or the booking of an order with a short first line is refused.
    2. Admin → Settings → DTDC courier: **service type** `LITE` (or what DTDC confirms), a delivery estimate (without it or a date the "shipped" message is skipped), pickup and parcel details if DTDC asks for them, then the status switch (and automatic booking only when a manual booking has worked).
    3. Settings → Notifications: order confirmation, shipping and delivery updates (already on, 2026-12-05; the messages also need item 13).
    4. Book from the order page, or, for a consignment made in the portal, type its number there (put the order number in the portal's Customer Reference Number) and do **not** also press Book.
    5. The order page shows the consignment number, or DTDC's reason for refusing.
    6. After pickup press **Check DTDC status**. If the order doesn't move, keep the status word and "Last reply from DTDC" (remove customer details before sharing) so the parser can be adjusted.

    Afterwards: a 15-minute scheduler for `/api/cron/dtdc` (the Vercel cron is daily), and name DTDC in the Privacy page.

## 5. Decisions that are settled (do not relitigate without the owner)

- Guest **and** registered checkout; **online payment only**, no COD.
- Money is integer paise; payment status and order status are separate vocabularies.
- Server authority via `SECURITY DEFINER` functions on a server-only Postgres connection; the browser has publishable key + RLS only.
- Guest orders are never reachable by RLS or by bare email; tokens are 256-bit, hash-only, POST-only lookup, token in URL fragment.
- No production payment simulation; the sandbox is dev-only and hard-disabled in production.
- The 3-step checkout UI stays; no frontend rebuild.
- **Admin:** staff identity lives only in `admin_members`; roles map to permissions in `admin_role_permissions`; no public admin sign-up; every page and mutation re-checks on the server; the CMS can never set `paid`, start a payment or claim a refund.
- **Revenue** = verified-paid, not cancelled, net of refunds, attributed to `paid_at` (India time); defined once in `src/lib/server/admin/revenue.ts`.
- A product's `id` is its permanent URL slug (carts, orders and links depend on it); products referenced by orders are archived, never deleted.
- **Customers may look up their parcel** on `/track` (owner, 2026-12-07; replaces "DTDC is back-office only"), with no personal or order details in the answer. WhatsApp: confirmed, shipped, delivered, plus cancellation. Tracking numbers and delivery dates are never invented; an order moves only on a status word listed in `src/lib/server/dtdc/parse.ts`.
- A coupon **replaces** any automatic discount. The old hard-coded "Demo discount" (5% over ₹799) was removed because it was a fake promotion; promotions are coupons now.
- Fulfilment moves one step at a time and only for paid orders; cancellation needs a reason and is allowed until the parcel ships; a cancelled or delivered order is final.
- Uploaded images are never deleted from Storage (order snapshots and duplicates may still reference them).
- **Image store: Cloudflare R2** (owner, 2026-12-01), for admin uploads and the catalog import, instead of Cloudinary. Supabase Storage and Cloudinary remain as fallbacks selected by config.
- **Images: the public URL is what Supabase stores** (no schema change), whichever provider holds the file. R2 is on when the key pair is set (then all five `R2_*` values are required and uploads fail closed); otherwise uploads fall back to Supabase Storage. Legacy Supabase image URLs stay valid. Server-side upload through our route, not presigned browser uploads (so permission/size/magic-byte checks stay in one place and no bucket CORS is needed). The lost second gate (Supabase Storage RLS) is accepted and mitigated: bucket-scoped token, server-only, audited uploads.

## 6. Recommended next steps (in order)

0. **Rotate the passwords** and settle repository visibility (§4 items 1, 2, 9).
1. **Clear the "Before launch" list** (§11, §4 item 7).
2. **Re-run the verify suites** (`db:verify`, `api:verify`, `admin:verify`), which are behind the code (§2). First read the gotchas in §7: demo products, the debug line, test coupons and R2 test uploads.
3. **Upgrade Next.js** (§4 item 8), then re-run `typecheck`, `lint`, `build` and the verify scripts.
4. **Finish the Analytics and Search Console setup** (§4 item 10), then watch GA4 Realtime during one real order.
5. **Tidy up:** remove the leftover debug line in `scripts/admin-verify.catalog.mjs` (§7), and decide whether `product images/` belongs in the repository.
6. **First-run acceptance in a real browser:** sign in as super admin, create a category and product with images, publish, check the storefront; place a sandbox order as guest and as a customer; walk it through fulfilment; cancel one; edit a banner, FAQ and a policy page; create a coupon and use it. Check phone and tablet widths for both storefront and admin (not yet eyeballed).
7. **Razorpay follow-ups:** move the §10 Razorpay checks into the repo (`api:verify` covers only the sandbox), and consider a reconciliation job for payments whose browser verification and webhook were both lost.
8. **Refunds:** a flow that consumes `refund_required` orders (surfaced in the dashboard, notification bell and order list), calls `refundPayment`, sets `refunded_paise` and moves the payment to `refunded` / `partially_refunded`. Revenue already subtracts `refunded_paise`.
9. **Messages:** finish WhatsApp and DTDC (§4 items 13 and 14), adding the private tracking link if wanted (it needs a new approved template). Emails, password reset UI and custom SMTP are not started.
10. **Ops:** deploy env vars (§3), `NEXT_PUBLIC_SITE_URL` (also used by the admin same-origin check), verify `clientIp()` behind the host's proxy, schedule `/api/cron/expire-reservations` if needed, monitor `refund_required` and stuck `pending_payment` orders, and load test checkout against a separate staging Supabase project (never the live site).
11. Possible admin polish: drag-and-drop ordering, product image deletion from Storage, per-product SEO preview, saved report views.

## 7. Gotchas

- Next.js 16.4 differs from older versions; read `node_modules/next/dist/docs/` first. Request-time reads must be behind `<Suspense>` (Cache Components). Admin pages export `instant = false` (staff-only, per-user, blocks on the server by design) and must not read `Date.now()` before dynamic data (`performance.now()` is used for the token memo).
- WhatsApp templates belong to one WhatsApp Business Account, and a number sends only its own account's templates. The system user behind the token must have that account assigned to it. Node's `fetch` to `graph.facebook.com` can time out on this machine (`whatsapp:check` sets the workaround itself).
- `proxy.ts` (Next 16's middleware) only refreshes admin sessions and redirects; it is not the security boundary.
- Server code that returns data to React must not call helpers from `"use client"` modules (a bug found and fixed: shared form defaults live in `src/lib/admin/product-values.ts`).
- Postgres `timestamptz` is parsed to ISO strings in `db.ts` (not `Date` objects) so values behave the same in JSON, props and comparisons.
- Migrations re-run in full each time (`db:migrate`): `0002` revokes all table grants and later files re-grant theirs; every migration ends with the function revoke loop and re-grants `is_catalog_staff()`. `0003`'s 13-argument `create_checkout_order` is dropped and replaced by `0008`'s 14-argument version on every run.
- `shadcn add` generated `select.tsx` etc. with a wrong `cn` import in this environment; it was fixed to `@/lib/utils`. Re-check after adding components.
- Windows shell quoting corrupts large inline scripts; write files with the editor tools.
- `next dev` allows one server per folder; a second one exits with "Another next dev server is already running".
- On Next 16.4.2, when a coding agent runs `build` or `dev`, the first attempt can stop with `SecurityFatalError` (Next's built-in upgrade notice); running it again works. It stops once Next is upgraded (§4 item 8).
- `api:verify` buys the demo products (e.g. `demo-glass-cleaner`). They are deleted from this database and migration `0004` no longer seeds them where real products exist, so run the suite against a separate database (a fresh one seeds them).
- `admin:verify`'s catalog module uploads test images; with R2 configured they go to the real bucket.
- `admin:verify` leaves its verification coupons **active**, including a `ZZBIG…` one worth ₹50,000 with no minimum and unlimited uses. Delete the `ZZ…` coupons after every run.
- `scripts/admin-verify.catalog.mjs:113` still contains a debug `writeFileSync` to a folder that no longer exists, so the catalog module stops there. Remove that statement (keep the page fetch and the `check` after it).
- Do not rehearse `catalog:import` or any other writing script with a faked service against the database: a rehearsal on 2026-11-30 expected to roll back, committed instead, and had to be reverted by hand. Use `--dry-run`.
- `admin:verify` assumes its temporary super admin is the only active one; with the real super admin present, 4 auth/team checks fail and the settings/team modules cascade (the harness suspends its own temporary admin). Pre-existing and unrelated to R2; fixing the test (create the check around a count of super admins) is a small follow-up.
- `next/image` refuses to optimise images hosted on a loopback/private address (`dangerouslyAllowLocalIP` is off), so a local fake of R2 can't render through the optimiser; real Cloudflare hosts are fine.
- Unpaid orders with no live hold are auto-cancelled after 24 h by `expire_reservations`. A coupon use is freed when its order is cancelled.
- `R2_PUBLIC_URL` is read when the app is built (`next.config.ts` image hosts): changing it needs a rebuild.
- `catalog:import` writes straight to the database, so no cache tag is expired: cached content such as the category chips catches up on its next 60-second revalidation.
- On this machine, stopping a background `npx next start` can leave its `node` process holding the port. Check the port, confirm the process is yours, then stop it.

- DTDC refuses a very short Destination Address Line 1 (a bare door number). It answers HTTP 200 with `status: OK` and the refusal inside `data[0]`.
- DTDC has no public API documentation: the request shape in `src/lib/server/dtdc/` follows community integrations. `prompts/dtdc_doc.md` (untracked) describes TrackingMore, a third-party service, not DTDC.
- Booking and cancelling are real actions on the DTDC account. Cancelling an order does not cancel its consignment (use **Cancel booking**), and a failed or unclear booking is never retried automatically: check the DTDC portal before **Book again**.
- `db:migrate` re-runs every migration. To add only `0012`, it was run alone in one transaction (2026-12-05).

## 8. Quick map of the work (by area)

Commits of 2026-12-01: `98ab7b6` Razorpay, `42b9fbb` R2 storage and catalog import, `344d835` "Demo price" line removed, `7e64d19` documents. Everything earlier is in `83434e0` (Admin CMS) and `2697313` (initial).

Commits of 2026-12-02: `fc5667f` checkout and order status, `6c8db53` phone UI and speed, `a6d5eee` admin sessions, `9849f7f` R2 upload fix (plus the docs commits `70e52d4`, `7ebda2e`). Commits of 2026-12-03: `3b580c0` Tag Manager and shop events, `5a5fb88` blog, sitemap, robots.txt and structured data.

- **Database:** `supabase/migrations/0001–0012`, `supabase/certs/`, `scripts/*`.
- **Server (storefront):** `src/lib/server/**` (except `admin/`), `src/app/api/**` (except `admin/`).
- **Admin server:** `src/lib/server/admin/**` (session, op dispatcher, `ops/*`, `queries/*`, exports, revenue, media), `src/app/api/admin/**`, `src/proxy.ts`, `src/lib/admin/**` (shared permissions, schemas, helpers).
- **Admin UI:** `src/app/admin/**`, `src/components/admin/**`.
- **Storefront changes:** `src/app/(main)/**`, `src/components/shop/**`, `src/components/checkout/{coupon-box,checkout-flow,review-step}.tsx`, `src/components/common/{markdown,cms-page,support-provider,whatsapp-link}.tsx`, `src/lib/services/{checkout,commerce-config}.ts`, `src/lib/server/{content,commerce-config,cms-page}.ts(x)`.
- **Tests:** `scripts/admin-verify*.mjs` (+ existing `db-verify`, `api-verify`).
- **Docs/config:** `README.md`, `Architecture.md`, `Admin-CMS.md`, `CLAUDE.md`, `handover.md`, `prompts/cms-plan.md`, `next.config.ts` (image hosts: R2 + Supabase), `package.json` (`react-markdown`, `aws4fetch`, scripts).
- **R2 media storage (2026-11-16):** `src/lib/server/r2.ts` (new), `src/lib/server/admin/media.ts` (storage switch + URL allow-list), `src/app/api/admin/upload/route.ts`, `next.config.ts`, `scripts/r2-verify.mjs` (new), `scripts/admin-verify.catalog.mjs` (provider-aware), `.env.example`, `prompts/r2-plan.md` (new), `package.json` (`aws4fetch`, `r2:verify`).
- **Razorpay (2026-11-30):** `src/lib/server/payments/razorpay.ts` (new), `payments/index.ts`, `src/app/api/payments/razorpay/session/route.ts` (new), `src/app/pay/razorpay/page.tsx` (new), `src/components/checkout/razorpay-pay.tsx` (new), `src/lib/checkout/contract.ts`, `.env.example`, `prompts/razorpay-plan.md` (new).
- **Cloudinary catalog (2026-11-30):** `scripts/catalog-products.mjs` and `scripts/catalog-import.mjs` (new), `src/lib/cloudinary.ts` (new), `src/components/common/product-image.tsx`, `src/lib/server/admin/media.ts`, `next.config.ts`, `.env.example`, `package.json` (`catalog:import`), `prompts/cloudinary-plan.md` (new), `product images/` (source pictures).
- **Catalog on R2 (2026-12-01):** `scripts/catalog-r2.mjs` (new), `scripts/catalog-import.mjs` (provider switch), `prompts/r2-catalog-plan.md` (new), docs. No change under `src/`.
- **Analytics (2026-12-03):** `src/components/common/google-tag-manager.tsx`, `src/lib/analytics.ts`, `src/lib/hooks/use-track-event.ts`, `src/components/shop/track-view-item.tsx`, `gtmId` in `src/lib/config/site.ts`, calls in the product, cart, checkout and return components.
- **Blog and search (2026-12-03):** `src/lib/blog/**`, `src/app/(main)/blog/**`, `src/app/sitemap.ts`, `src/app/robots.ts`, `src/components/common/json-ld.tsx`, canonical links on public pages, `prompts/blog_plan.md`, `prompts/google_setup_guide.md`.
- **Order downloads (2026-12-05, uncommitted):** `src/lib/server/admin/documents/`, the two new routes under `src/app/api/admin/`, `src/components/admin/order-documents.tsx`.
- **DTDC (2026-12-05):** `supabase/migrations/0012_dtdc.sql`, `src/lib/server/dtdc/**`, `src/lib/admin/schemas/dtdc.ts`, `src/lib/server/admin/{ops,queries}/dtdc.ts`, `src/components/admin/dtdc-*.tsx`, `src/app/admin/(panel)/settings/dtdc`, `src/app/api/cron/dtdc`, `vercel.json`, `prompts/dtdc-plan.md`; small edits in payments, the WhatsApp dispatcher, admin order, settings and op registry.
- **WhatsApp (2026-12-03, committed 2026-12-05):** `supabase/migrations/0011_whatsapp.sql`, `src/lib/server/whatsapp/**`, `src/lib/whatsapp/types.ts`, `src/app/api/webhooks/whatsapp`, `src/app/api/cron/whatsapp`, `src/components/admin/whatsapp-*.tsx`, `src/lib/server/admin/{ops,queries}/whatsapp.ts`, `scripts/whatsapp-check.mjs`, `prompts/metawhatsapp*.md`; small edits in checkout, payments, admin order and settings code.

## 9. Cloudflare R2 media storage (added 2026-11-16)

**What changed:** new admin uploads are signed (SigV4, real body hash) and `PUT` to the R2 bucket by `POST /api/admin/upload`; the route returns `R2_PUBLIC_URL/<folder>/<year>/<uuid>.<ext>` and the admin forms save it in Supabase like before. `assertAllowedImageUrl` now accepts R2 + legacy Supabase + `/products/*` and rejects traversal, query/fragment, backslash, encoded slashes and look-alike hosts. `next.config.ts` allows the `R2_PUBLIC_URL` host in `images.remotePatterns`. No SQL, no new table, no change to payment, checkout or order code.

**Verified (what was actually run):**

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint -- --max-warnings=0`, `npm run build` | Clean |
| Client bundles scanned for `R2_SECRET_ACCESS_KEY`, `R2_ACCESS_KEY_ID`, the S3 endpoint/account id, `aws4fetch`, `AWS4-HMAC-SHA256` | 0 files each |
| `r2.ts` + `media.ts` against a local fake S3 that verifies SigV4 itself (independent implementation, payload hash included) | 23 of 24 assertions green: signed uploads, byte-identical readback, Content-Type/Cache-Control, special-character keys, allow-list accepts/rejects, wrong secret → generic error, missing `R2_PUBLIC_URL` → fail closed, `/<bucket>` in the endpoint tolerated, non-https refused. The 24th was a flawed assertion in the throwaway script (stale request log), not a product fault |
| `ONLY=catalog,cms npm run admin:verify` through the **real Next.js route** in R2 mode (dev server pointed at the fake S3) | 166 passed, 4 failed. All Image-upload checks pass, including the new R2/allow-list ones. The 4 failures are the pre-existing harness limit in §7 |
| `ONLY=catalog,cms,settings` on the Supabase fallback path (server on :3000 before it stopped) | Catalog and CMS modules passed; only the §7 harness failures appeared |
| `next/image` optimiser with the R2 host | The configured pattern matches (request reached Next's SSRF guard, which blocks only my loopback fake); a different path on the same host and a foreign host are rejected at the pattern stage |

**Verified later with real credentials (2026-12-01):** `r2:verify` 13/13 (public access on the custom domain, served `Content-Type`/`Cache-Control`, anonymous writes refused), and the catalog pictures load on the storefront (§11).

**Provider choice: settled on 2026-12-01 (R2).** Supabase Storage stays as the config fallback. Accepted trade-off: with R2 the upload route's permission check is the only write gate. Switching later does not break existing images (both URL prefixes stay allowed), but moving old objects needs a copy-and-rewrite script that does not exist. The comparison made on 2026-11-16 is in Git history (this file at `7e64d19`).

**Verified on 2026-12-02:** an upload through the admin panel against real R2, after the `Content-Length` fix (see Current status).

## 10. Razorpay (added 2026-11-30)

**What changed:** new adapter `src/lib/server/payments/razorpay.ts` (registered in `index.ts`), `POST /api/payments/razorpay/session`, the `/pay/razorpay` page with `components/checkout/razorpay-pay.tsx`, and one request/response shape in `checkout/contract.ts`. No SQL, no new dependency, no change to the checkout, return or admin screens.

| Check (all on 2026-11-30) | Result |
|---|---|
| `typecheck`, `lint --max-warnings=0`, `build` | Clean |
| `db:migrate`, `db:verify` | Applied; 73 passed |
| `api:verify` (sandbox gateway) | 100 passed (a first attempt stopped at 86 when the dev server it used exited) |
| `admin:verify`, `ONLY=cms,inventory,orders` (sandbox) | 256 passed, 4 failed (the §7 harness limit) |
| `admin:verify` catalog module | **Incomplete:** stops at a leftover debug `writeFileSync` (`scripts/admin-verify.catalog.mjs:113`) pointing at a folder that no longer exists |
| Razorpay API checks with test keys (throwaway script) | 39 passed: real order creation, retry resumes it, prefill privacy, forged signatures, webhooks signed with our secret (failed, captured, replay, wrong amount) |
| Real browser (Chrome, phone viewport), Razorpay test netbanking | Success: paid, order placed, cart cleared, Razorpay shows `captured`. Failure: Razorpay offered a retry and no success was shown |
| Production server with test keys | `503 PAYMENT_NOT_CONFIGURED`; Razorpay routes 404; secrets absent from client bundles |

**Not verified:** live keys, webhooks actually sent by Razorpay (needs a public URL), UPI and card payments, registered-customer checkout on Razorpay (covered on the sandbox only).

**Open items found during testing:** `admin:verify` leaves its verification coupons active, including a `ZZBIG…` one (₹50,000 off, no minimum, unlimited uses). This run's five and the five older ones from 2026-10-27 were deleted on 2026-11-30 (none had been used; no coupons remain). After any `admin:verify` run, delete the `ZZ…` coupons. Next.js 16.4.2 has published security advisories (`npm audit`; fix: 16.4.6). The dev server logged "We couldn't load products right now" a few times on cold start and during content edits (pages returned 200); cause not investigated.

## 11. Real catalog on Cloudflare R2 (imported 2026-12-01)

**State: done.** `npm run catalog:import -- --stock 100 --hide-demo` was run against this database: six products and three categories (Combo Packs, Wall Protection Film, Super Sponge) created, 12 pictures uploaded to R2 under `products/catalog/`, six demo products unpublished (not deleted). Plan, product table and rollback: [prompts/r2-catalog-plan.md](prompts/r2-catalog-plan.md). The earlier Cloudinary plan ([prompts/cloudinary-plan.md](prompts/cloudinary-plan.md)) was never run; its code remains as the fallback when R2 credentials are blank.

**Owner's choices:** price = folder name; all pictures in each folder used; 100 units opening stock for each product; hide the demo products.

**How it behaves:**

- Order of work: upload every picture and read it back from `https://images.superwalls.in`, then change the database in one transaction. If any picture fails, the database is left alone.
- Square JPEGs are stored untouched; the PNGs became WebP (about 2 MB → 200 KB each); the two landscape photos (149 "Super Sponge Wall Erasers (1).png", 899 "SuperWalls Cleaning Essentials Flat Lay.png") were padded to square with softened edge bands, where a faint streak shows where a plant or cloth touches the edge. Square originals would avoid it.
- Re-running **overwrites** the name, tagline, description, unit, price, category and pictures of these six with what [scripts/catalog-products.mjs](scripts/catalog-products.mjs) says, so admin-panel edits to those fields are lost. Stock, published state and sort order of existing products are left alone. Changed pictures get new URLs; old objects stay in the bucket.
- A file in a product folder that is not listed in that script stops the import.
- The script writes straight to the database, without admin activity-log entries (opening stock does get a stock-ledger row).

**Checked on 2026-12-01:** `r2:verify` 13/13; dry run; `typecheck`, `lint`, `build`; 61 read-only checks (saved text, prices, categories, stock, ledger rows, every picture URL, the upload allow-list rule, shopper-visible product list); on a local production server, the home and six product pages returned 200 and all 12 pictures resized through `/_next/image`; headless Chrome at phone width showed home, one product page and the cart with no broken pictures or page errors. After the import, a fixed "Demo price" line was removed from the product page and rechecked the same way. **Not checked:** checkout of a new product, saving one of them in the admin panel, tablet/desktop layouts, a deployed environment; `db:verify`, `api:verify`, `admin:verify` (not run since 2026-11-30, see §2).

**Before launch:**

- Misspelled roll labels in the artwork: "Portecen" on 399.jpeg, "Portectont" on 499.jpeg. Replace the files and re-run the import.
- Several photos show a blue cloth that no listing includes.
- 100 units each is an opening figure, not a stock count.
- Confirm the delivery fee and minimum order (the live home page showed free delivery above ₹299 on 2026-12-03); Terms and Privacy still carry demo wording until staff publish their own.
