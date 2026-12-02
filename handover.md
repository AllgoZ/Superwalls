# SuperWalls – Handover

**Last updated:** 2026-12-02 · **Branch:** `main` · **Commits:** the initial commit, the Admin CMS / storefront-content work, and (2026-12-01) the Cloudflare R2 media storage (§9), Razorpay (§10) and catalog import (§11), committed and pushed to `origin/main` (see `git log`). The `product images/` folder (about 21 MB) is **not** in git, so keep a copy: it is needed to re-run the import. No secrets are in tracked files.

**2026-12-02 update (database move, checkout and order fixes; committed to `main`):**
- **Database moved to a new Supabase project in Mumbai (`ap-south-1`)**; the Tokyo one was deleted. Migrations 0001-0010 were applied with `npm run db:migrate`, then `catalog:import -- --stock 100 --hide-demo` loaded the six real products at stock 100 (demo products hidden, images on R2 `products/catalog/`). The new project is empty otherwise: **no admin member yet** (run `admin:bootstrap`), CMS sections/FAQs/settings are the migration defaults, and Auth URL + SMTP settings must be redone. Vercel's function region is `bom1`; its Production env vars must point at the new project. `db:verify`, `api:verify` and `admin:verify` were **not** re-run after the move or after this checkout work.
- **Checkout asks only for mobile, PIN code, city and state** (shown in this order: name, mobile, PIN + city, house/flat, area, state with Tamil Nadu first and preselected, delivery instructions last; nothing is labelled "optional"). No email is collected: a guest is stored as `<mobile>@guest.invalid` (`src/lib/guest-identity.ts`), a missing name as "Customer". `checkoutAddressSchema` governs checkout; the profile address editor keeps the strict `addressSchema`. Saved addresses are only offered when a name and street were typed (the table requires them). The 1-2-3 progress sits in the header (`CompactStepper`, owned by `CheckoutFlow`); review order is items, order summary, delivering to, payment.
- **An order is "placed" only when the payment is verified** (`isOrderPlaced` in `src/lib/orders/status.ts`: paid AND on the fulfilment timeline). A paid-but-cancelled order (sold out while paying) shows a refund notice and keeps the cart. "My Orders" lists paid/refunded orders plus the newest unpaid one that can still be paid; "Placed on" appears only for paid orders. A leftover "you started a payment" notice is cleared by asking the server (`settlePendingCheckout`).
- **Razorpay test keys:** regenerating a key in the dashboard invalidates the previous pair at once, which is why checkout kept failing with `401 Authentication failed` (shown to shoppers as "We couldn't start the payment"; the real reason is in `payments.failure_reason` and the server log). Use one generated pair (Key Id and Secret from the same generation), no IP whitelist (Vercel has no fixed IP), and **restart `npm run dev` after changing `.env.local`**. At the time of writing `.env.local` still held an older, dead pair. The production webhook (`https://www.superwalls.in/api/payments/webhook/razorpay`) answers 404 until the Vercel Production env has `rzp_live_` keys, `RAZORPAY_WEBHOOK_SECRET` and `PAYMENT_PROVIDER=razorpay`.
- **Next:** WhatsApp (phone-number account, order and tracking messages); hide the `@guest.invalid` identity in admin's email column; the claim-by-verified-email path no longer matches new guest orders (token claim still works). Local-only audit reports (`prompts/arch_*`, `prompts/cloudflarev1*`, `prompts/checkout_*`) are not committed. The Next.js 16.4.2 security notice is still open (patched in 16.4.5 or later; needs the owner's consent to upgrade).

**2026-12-02 (UI/speed, uncommitted at the time of writing):** swipe gallery, related products row, cart-bound quantity selector (0 removes), small-phone fixes (cart row, buy bar), cached server catalogue + browser snapshot (see Architecture 5.2b). Measured on a production build with a slow-4G profile: product page browser database calls 1 to 0, cart 3 to 2 (first line paints about 0.8 s sooner on repeat visits), a quantity tap paints in about 33 ms. Not re-run: `db:verify`, `api:verify`, `admin:verify` (the last would confirm admin edits refresh the cached catalogue). Plan: `prompts/ux_perf_plan.md` (untracked).

**2026-12-02 (admin sessions, uncommitted at the time of writing):** the live admin sometimes bounced to the login while moving between sections. Cause class: a transient Supabase Auth failure (verify or refresh) was treated as a sign-out. Fixed as described in Architecture 5.2c; tested with a fake Supabase (11 checks) and a real sign-in plus 11 navigations locally. Not reproducible on demand against the live site, so watch Vercel logs for `[admin-session]` lines after deploying. Also learned: Vercel `SUPABASE_DB_URL` must use the transaction pooler (port 6543); the session pooler allows only 15 connections in total.

**Next thing to do:** rotate the passwords (§4 items 1 and 2), then clear "Before launch" in §11.

Read order for a newcomer: [README.md](README.md) → [Architecture.md](Architecture.md) → [Admin-CMS.md](Admin-CMS.md) → this file. Agent rules: [CLAUDE.md](CLAUDE.md). The original spec is [prompts/supabase_integration.md](prompts/supabase_integration.md); the admin brief is [prompts/cms.md](prompts/cms.md) and its plan [prompts/cms-plan.md](prompts/cms-plan.md).

## 1. Where things stand

| Area | State |
|---|---|
| Storefront UI (home, product, cart, buy-now, help, legal) | Done. Homepage banners/sections/footer, category filter, FAQs, contact details and legal pages are now **managed from the admin panel** |
| Supabase schema, RLS, SQL functions, pg_cron | **Done and applied** (migrations 0001–0010) |
| Guest + registered checkout (3-step design kept) | Done. Now also: coupon box in the review step, delivery rules from the database |
| Payment lifecycle, inventory reservation, guest tracking/claim, auth | Done, tested with the sandbox gateway |
| **Admin CMS** (`/admin`) | **Built**: login + roles, dashboard, products, categories, orders, customers, inventory, promotions, banners/sections/footer, pages, FAQs, reports + CSV, settings, team, activity log. See [Admin-CMS.md](Admin-CMS.md) |
| **Media storage: Cloudflare R2** | **Chosen by the owner and connected locally (2026-12-01).** Bucket `superwalls`, public at `https://images.superwalls.in`; `r2:verify` 13/13. Admin uploads now go there (an actual upload through the admin panel has not been tried against real R2). A deployed environment still needs the variables |
| **Razorpay** | **Connected with test keys and verified locally (§10).** Live keys, a dashboard webhook and a deployed environment are still needed |
| **Real catalog** | **Imported on 2026-12-01 (§11).** Six products in three categories, 12 pictures on R2, 100 units each; the six demo products are unpublished |
| **Refunds** | **Not built.** Cancelling a paid order restocks it and flags the payment `refund_required`; nothing is refunded or claimed as refunded |
| Transactional emails / WhatsApp sending, password reset UI | **Not built** (notification switches only store preferences) |
| Legal text, contact details, delivery settings | **Placeholders** until staff enter them in the admin panel (contact fields start empty on purpose) |
| Browser end-to-end testing of the UI (storefront **and** admin) | **Mostly not done.** Browser runs so far: a Razorpay test payment, success and failure (§10), and phone-sized headless screenshots of the home, product and cart pages (§11). Everything else was verified over HTTP; tablet layouts and the admin panel have not been eyeballed |

**Practical consequence today:** the shop (this database) shows the six real products (checked 2026-12-01: 6 published products, 3 categories, 1 staff member, no orders or coupons). Locally (`PAYMENT_PROVIDER=razorpay`, test keys) checkout takes Razorpay test payments. A production build with these test keys returns `503 PAYMENT_NOT_CONFIGURED` and creates nothing, by design.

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

Notes: the pooler of the new project allows 15 connections, so run `db:verify` (it opens a dozen for its race test) while the dev server is idle or stopped. Earlier runs against the Sydney project took ~40 minutes because of network latency; on Tokyo the full chain takes minutes. Re-run these before relying on this table if more changes have landed.

**Since then:** on 2026-12-01 `typecheck`, `lint` and `build` were clean, `r2:verify` passed 13/13 and the catalog checks in §11 passed. `db:verify`, `api:verify` and `admin:verify` were last run (partly) on 2026-11-30 (§10), **before** the image allow-list in `media.ts` gained Cloudinary; they have not been run since.

## 3. Environment and accounts

- **Supabase project** (region ap-south-1, Mumbai, since 2026-12-02; the earlier Tokyo and Sydney projects were replaced). Values are in git-ignored `.env.local`; `.env.example` is a credential-free template. **No new environment variable was added by the admin CMS.**
- **Server DB access** is `SUPABASE_DB_URL` via the **IPv4 session pooler**. TLS is verified against the pinned CA in `supabase/certs/`.
- **There is no usable service-role key** and the CMS deliberately does not need one: admin identity is a database table, all privileged writes run on the server's Postgres connection, and uploads use the server-only R2 key (in the Supabase Storage fallback, the admin's own token under Storage RLS).
- **Cloudflare R2** (bucket `superwalls`): all five `R2_*` values are set in `.env.local`, with `R2_PUBLIC_URL=https://images.superwalls.in`. All server-only.
- `.env.local` sets `PAYMENT_PROVIDER=razorpay` with a **test** key pair (`rzp_test_…`; no live key is in the file) and a locally generated `RAZORPAY_WEBHOOK_SECRET`, plus `PAYMENT_SANDBOX_WEBHOOK_SECRET` and `CRON_SECRET`. For `api:verify` / `admin:verify` set `PAYMENT_PROVIDER=sandbox` temporarily, then set it back. **Never use `sandbox` in a deployed environment.**
- **Cloudinary:** no values in `.env.local`; the three names in `.env.example` matter only for the unused fallback.
- **Repository:** `AllgoZ/Superwalls` on GitHub, **public** (checked 2026-12-01). Keep credentials, personal addresses and account details out of tracked files.
- **A deployed environment needs** (names only; see `.env.example`): the two `NEXT_PUBLIC_SUPABASE_*` values, `SUPABASE_DB_URL`, `NEXT_PUBLIC_SITE_URL`, `PAYMENT_PROVIDER`, the three `RAZORPAY_*` values, the five `R2_*` values (`R2_PUBLIC_URL` must be present **at build time**, or product pictures won't load), and `CRON_SECRET` if the cron route is used.
- There is one database: the Supabase project in `.env.local`. Verification and import scripts write to it.
- Ports 3000 and 3100 on this machine are used by other projects; run this app with `npm run dev -- --port 3457` and pass `BASE_URL=http://localhost:3457` to the verify scripts.

## 4. Actions required by a human

Numbers are kept stable because other sections refer to them. Most urgent: **1** and **2** (rotate passwords) and **9** (repository visibility), then **7** (before launch), **8** (security upgrade) and **3** (live payments).

0. **Cloudflare R2: connected locally (2026-12-01).** Still to do: upload a product image in the admin panel and confirm it shows on the storefront, and set the five variables in every deployed environment. Rotate the S3 token if it was ever pasted into a chat.
1. **First super admin: done** (the account is listed in the admin panel under Settings → Team). **Rotate its password:** Supabase → Authentication → Users → reset password. Further staff: they sign up at `/signup`, then a super admin invites them under Settings → Team. To provision an admin on a fresh database see [Admin-CMS.md](Admin-CMS.md) §1.
2. **Rotate the database password** (Supabase → Project Settings → Database). Then update `SUPABASE_DB_URL` in `.env.local` (URL-encode special characters) and in any deployed environment.
3. **Take Razorpay live** (README "Payment gateway setup" and [prompts/razorpay-plan.md](prompts/razorpay-plan.md)).
4. **Supabase dashboard:** Auth → URL Configuration (Site URL + redirect URLs); keep **Confirm email ON** (guest-claim-by-verified-email and admin invitations both depend on it); configure **custom SMTP**; confirm `pg_cron` and job `superwalls-expire-reservations`.
5. In the admin panel: enter the real **store, contact, delivery** settings and publish real **Privacy / Terms / Shipping / Refund** pages. Set the WhatsApp number in Settings → Contact (or `NEXT_PUBLIC_WHATSAPP_NUMBER`).
6. Review the pushed work and open a PR/branch flow if you want review before further changes (it was committed straight to `main` on request).
7. **Before launch** (§11): fix the misspelled roll labels in the ₹399 and ₹499 posters, confirm the stock figures, and enter real delivery settings.
8. **Approve the Next.js security upgrade.** The project is on 16.4.2, which has published security advisories (`npm audit`; fixed in 16.4.6). It has not been run: `next upgrade --agent=security` can work in the current folder or in a separate Git worktree (a worktree would not contain the untracked `product images/` folder).
9. **Decide whether the GitHub repository should stay public** (GitHub → Settings → General → Change repository visibility). Making it private does not recall anything already copied.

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
4. **Try an admin image upload against R2** (§4 item 0).
5. **Tidy up:** remove the leftover debug line in `scripts/admin-verify.catalog.mjs` (§7), and decide whether `product images/` belongs in the repository.
6. **First-run acceptance in a real browser:** sign in as super admin, create a category and product with images, publish, check the storefront; place a sandbox order as guest and as a customer; walk it through fulfilment; cancel one; edit a banner, FAQ and a policy page; create a coupon and use it. Check phone and tablet widths for both storefront and admin (not yet eyeballed).
7. **Razorpay follow-ups:** move the §10 Razorpay checks into the repo (`api:verify` covers only the sandbox), and consider a reconciliation job for payments whose browser verification and webhook were both lost.
8. **Refunds:** a flow that consumes `refund_required` orders (surfaced in the dashboard, notification bell and order list), calls `refundPayment`, sets `refunded_paise` and moves the payment to `refunded` / `partially_refunded`. Revenue already subtracts `refunded_paise`.
9. **Emails / WhatsApp:** order confirmation with the private tracking link, shipping updates, password reset UI, custom SMTP. The notification switches and the audit log are ready for it.
10. **Ops:** deploy env vars (§3), `NEXT_PUBLIC_SITE_URL` (also used by the admin same-origin check), verify `clientIp()` behind the host's proxy, schedule `/api/cron/expire-reservations` if needed, monitor `refund_required` and stuck `pending_payment` orders.
11. Possible admin polish: drag-and-drop ordering, product image deletion from Storage, per-product SEO preview, saved report views.

## 7. Gotchas

- Next.js 16.4 differs from older versions; read `node_modules/next/dist/docs/` first. Request-time reads must be behind `<Suspense>` (Cache Components). Admin pages export `instant = false` (staff-only, per-user, blocks on the server by design) and must not read `Date.now()` before dynamic data (`performance.now()` is used for the token memo).
- `proxy.ts` (Next 16's middleware) only refreshes admin sessions and redirects; it is not the security boundary.
- Server code that returns data to React must not call helpers from `"use client"` modules (a bug found and fixed: shared form defaults live in `src/lib/admin/product-values.ts`).
- Postgres `timestamptz` is parsed to ISO strings in `db.ts` (not `Date` objects) so values behave the same in JSON, props and comparisons.
- Migrations re-run in full each time (`db:migrate`): `0002` revokes all table grants and later files re-grant theirs; every migration ends with the function revoke loop and re-grants `is_catalog_staff()`. `0003`'s 13-argument `create_checkout_order` is dropped and replaced by `0008`'s 14-argument version on every run.
- `shadcn add` generated `select.tsx` etc. with a wrong `cn` import in this environment; it was fixed to `@/lib/utils`. Re-check after adding components.
- Windows shell quoting corrupts large inline scripts; write files with the editor tools.
- `next dev` allows one server per folder; a second one exits with "Another next dev server is already running".
- On Next 16.4.2, when a coding agent runs `build` or `dev`, the first attempt can stop with `SecurityFatalError` (Next's built-in upgrade notice); running it again works. It stops once Next is upgraded (§4 item 8).
- `api:verify` buys the demo products (e.g. `demo-glass-cleaner`), which are hidden since the 2026-12-01 import: re-publish them for the run and hide them again afterwards.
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

## 8. Quick map of the work (by area)

Commits of 2026-12-01: `98ab7b6` Razorpay, `42b9fbb` R2 storage and catalog import, `344d835` "Demo price" line removed, `7e64d19` documents. Everything earlier is in `83434e0` (Admin CMS) and `2697313` (initial).

- **Database:** `supabase/migrations/0001–0010`, `supabase/certs/`, `scripts/*`.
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

**Not verified:** an upload through the admin panel against real R2.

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
- Delivery fee (₹49) and free-delivery threshold (₹499) are still the defaults; Terms and Privacy still carry demo wording until staff publish their own.
