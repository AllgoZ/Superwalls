@AGENTS.md

# SuperWalls – instructions for Claude Code

Mobile-first storefront: Next.js 16 (App Router, Cache Components) + TypeScript + Tailwind v4 + shadcn/base-ui + Supabase (Postgres/Auth/RLS), Razorpay payments, product pictures on Cloudflare R2. Read [README.md](README.md) for usage, [Architecture.md](Architecture.md) for design, [Admin-CMS.md](Admin-CMS.md) for the admin panel, [handover.md](handover.md) for current status and next steps.

## Non-negotiables

- **Next.js here is not the one you know.** Before framework-level changes (routing, caching, `params`, route handlers, `next.config.ts`) read the matching guide in `node_modules/next/dist/docs/`. Known specifics: `params`/`searchParams` are async and must be read behind `<Suspense>`; use `connection()` for request-time data; Route Handlers that must not prerender need request access; rethrow Next control-flow errors with `unstable_rethrow`; run `npx next typegen` if `PageProps`/`RouteContext` types are missing.
- **Online payment only. Guest and registered checkout both stay supported.** Never add Cash on Delivery.
- **Never simulate a successful production payment.** With no gateway configured, checkout must return `503 PAYMENT_NOT_CONFIGURED` before creating an order. The sandbox gateway is dev-only and must stay refused when `NODE_ENV=production`.
- **Privileged credentials stay server-side.** Do not introduce a `NEXT_PUBLIC_` variable for anything secret, and do not add a service-role key. Server code lives in `src/lib/server/` and starts with `import "server-only"`.
- **Razorpay is the implemented gateway** (`src/lib/server/payments/razorpay.ts`). In production it is active only with a `rzp_live_` key and `RAZORPAY_WEBHOOK_SECRET`; don't relax that. The `RAZORPAY_*` secrets are server-only and never printed; the key id reaches the browser only through the session route.
- **Admin image uploads have two config-selected providers: Cloudflare R2 (when the `R2_*` key pair is set) or Supabase Storage (default while the R2 credentials are blank).** The owner chose R2 (2026-12-01): bucket `superwalls`, public at `https://images.superwalls.in`; keep the Supabase path as the config fallback, and don't assume a deployed environment has the `R2_*` values. `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` are server-only (never `NEXT_PUBLIC_`, never printed, never committed; scripts print variable *names* only). In the app, the only code that writes to R2 is `src/lib/server/r2.ts`, reached through `storeImage` in the permission-checked `POST /api/admin/upload`; the other writers are the hand-run scripts `catalog-r2.mjs` (catalog import) and `r2-verify.mjs`. Image URLs saved through the app pass `assertAllowedImageUrl`; don't loosen that allow-list. Plan: `prompts/r2-plan.md`.
- **Catalog import** (`scripts/catalog-import.mjs`) puts pictures in R2 under `products/catalog/` when the R2 key pair is set (`scripts/catalog-r2.mjs`; content-hashed, immutable names). Product names, text and prices for the import live in `scripts/catalog-products.mjs`. Plan: `prompts/r2-catalog-plan.md`.
- **Cloudinary is an unused fallback** (the import uses it only without R2 credentials; nothing was ever uploaded there). `CLOUDINARY_API_KEY`/`CLOUDINARY_API_SECRET` are server-only and read by that script alone; the app reads only `CLOUDINARY_CLOUD_NAME` and accepts only our own cloud's URLs. Stored Cloudinary URLs must keep the `f_auto,q_auto/` step, which the storefront loader (`src/lib/cloudinary.ts`) rewrites to the needed width.
- **Do not trust the client.** Prices, totals, stock, payment status and ownership are decided server-side/in SQL. A redirect or client callback never marks an order paid; only `finalize_payment` (from a verified event) does.
- **Money is integer paise** end to end. Format only at the UI edge (`src/lib/formatters`).
- **Never commit secrets.** `.env.local` is git-ignored; `.env.example` is a credential-free template. Don't print secret values in output or logs.
- **The GitHub repository is public** (checked 2026-12-01). Besides secrets, keep personal email addresses, account details and local machine paths out of tracked files, docs included.
- Keep the existing 3-step checkout design; extend it, don't rebuild it.
- **Checkout stays light:** the required fields are mobile, PIN code, city and state; no email is collected (a guest is `<mobile>@guest.invalid`, see `src/lib/guest-identity.ts`). Don't re-add required fields or an email input without the owner asking. The coupon "once per customer" rule and the admin guest grouping key on that identity.
- **"Placed" means verified paid:** success screens, cart clearing and "Placed on" wording go through `isOrderPlaced` (`src/lib/orders/status.ts`); never treat `paymentStatus === "paid"` alone as success (a paid order can be cancelled for stock).
- **Admin identity lives only in `admin_members`** (never in user-editable metadata), and customers never get admin rights automatically. There is no public admin sign-up. Every admin page and every admin mutation re-checks the session and the permission on the server; hiding a link is not security. The CMS must never mark an order paid, create a payment session or claim a refund happened.
- **Third-party tags:** Google Tag Manager is the only one. Never load it on `/admin`, `/pay`, `/track` or any page with a secret in its address, and put no personal data in data-layer events (`src/lib/analytics.ts`). Add analytics and ad tags inside Tag Manager, not in code.
- **Public pages and blog:** a new public page needs a canonical link and a sitemap entry. Blog and listing text states only product facts that the packaging or listings support (no invented application, temperature or delivery claims).

## Commands

```bash
npm run dev            # http://localhost:3000
npm run typecheck      # tsc --noEmit
npm run lint           # eslint (CI bar: --max-warnings=0)
npm run build          # production build
npm run db:migrate     # apply supabase/migrations/*.sql (idempotent) using SUPABASE_DB_URL
npm run db:verify      # 73 database checks (races, RLS, idempotency, guest isolation)
npm run api:verify     # 100 end-to-end checks; needs `npm run dev` running, PAYMENT_PROVIDER=sandbox and the demo products published
npm run admin:verify   # admin CMS checks (auth, roles, every module, storefront sync); needs `npm run dev` (BASE_URL=http://localhost:<port> if not 3000)
npm run admin:bootstrap -- --email you@example.com   # provision the FIRST super admin (see Admin-CMS.md)
npm run r2:verify      # live Cloudflare R2 checks (signed upload, public delivery, anonymous writes refused); needs the five R2_* vars, no dev server
npm run catalog:import -- --dry-run                 # checks "product images" against catalog-products.mjs; changes nothing
npm run catalog:import -- --stock 100 --hide-demo   # WRITES: uploads to R2, creates/updates products (overwrites their text, price, pictures), hides demo products. Already run on 2026-12-01: only re-run when the owner asks
```

Definition of done for a change: `typecheck`, `lint`, and `build` clean; if you touched SQL or `src/lib/server/**` or `src/app/api/**`, also `db:migrate` + `db:verify` + `api:verify`; if you touched anything under `src/**/admin/**`, `src/app/admin/**` or storefront content, also `admin:verify`; if you touched `src/lib/server/r2.ts`, `src/lib/server/admin/media.ts` or the upload route, also `r2:verify` (when R2 credentials are available); if you touched the catalog scripts, `catalog:import -- --dry-run`; if you touched `src/lib/cloudinary.ts` or `product-image.tsx`, check the pictures in a browser. `api:verify` covers only the sandbox gateway, so check Razorpay changes with test keys in a browser as well.

## Conventions

- **Database changes** go in a new numbered file under `supabase/migrations/` (never edit an applied migration's meaning silently; migrations must stay idempotent). New functions are `SECURITY DEFINER`, set `search_path`, and have `EXECUTE` revoked from `public/anon/authenticated` (migration 0003's final loop does this for all public functions; repeat that revoke for any function a later migration adds). Lock order: products (by id) → orders → payments → reservations.
- **New table = RLS on + explicit grants.** Default is no access for `anon`/`authenticated`.
- **Adding an API route:** wrap in `handle()` from `src/lib/server/http.ts`, validate input with a zod schema from `src/lib/checkout/contract.ts` (or add one), call `enforceRateLimit`, throw `ApiError` with a stable code. Add checks to `scripts/api-verify.mjs`.
- **Adding a payment provider:** implement `PaymentGateway` (`src/lib/server/payments/types.ts`), register in `payments/index.ts`, verify signatures over the raw body before parsing, return a stable `eventId`. Details in README "Payment gateway setup".
- **UI reads data via the service layer** (`src/lib/services`), not by calling Supabase from components. Shared request/response shapes live in `src/lib/checkout/contract.ts`.
- **Styling:** Tailwind v4 tokens in `src/app/globals.css` (brand blue ≈ `#0654B4`, yellow ≈ `#FCC000`); reuse `src/components/ui` and `src/components/common` before adding new primitives. Mobile-first.
- Match surrounding code style; no unnecessary comments; keep comments for non-obvious *why*.
- **Phone UI:** check at 280-430 px. A horizontal scroller that contains `sr-only` (absolutely positioned) content must be `relative`, or it stretches the page sideways. Button pairs that stack on phones use `w-full sm:flex-1`, never bare `flex-1`. Storefront server pages read `getCatalogue()` (`src/lib/server/catalogue.ts`, cached, tag `products`), the browser uses `src/lib/services/products.ts` (shared request + saved snapshot); don't add per-visit database reads to home or product pages.

- **Adding an admin feature:** read queries go in `src/lib/server/admin/queries/` (take the `AdminContext`, call `assertCan`); mutations are entries in `src/lib/server/admin/ops/` made with `defineOp({ name, permission, input: zod, run, audit, revalidate })` and registered in `ops/index.ts`. The single dispatcher `POST /api/admin/op/<name>` does origin check, session, permission, rate limit, validation, audit log and cache invalidation. Pages call `requireAdmin("<permission>")` first and export `instant = false`. New permissions: add to `src/lib/admin/permissions.ts` AND the matrix in a new migration (`admin_role_permissions`). Revenue is defined once in `src/lib/server/admin/revenue.ts`; never re-derive it.
- Admin migrations (0006+): every new table has RLS on and no browser grants unless the storefront must read it; every new SQL function re-checks `admin_has_permission` and the migration ends with the revoke loop (and re-grants `is_catalog_staff()`).

## Environment notes (this machine)

- `next dev` allows only one server per folder. If `npm run dev -- --port 3457` says "Another next dev server is already running", the user's own server holds the lock: use it (or ask) instead of killing it.
- `npm run admin:verify` (the always-run authentication section) assumes its temporary super admin is the **only** active super admin. Once the real super admin exists in the database, four checks fail ("last active super admin cannot be suspended", "super admin can suspend a member", and the two suspended-session checks) and the settings/team modules cascade, because the test's own SQL suspends its temporary admin. This is a known test-harness limit, not a regression; run `ONLY=catalog,cms,inventory,orders` for the modules you touched. The catalog module also stops partway at a leftover debug `writeFileSync` (`scripts/admin-verify.catalog.mjs:113`), and with R2 configured its test uploads go to the real bucket.
- The demo products have been unpublished since the 2026-12-01 catalog import. `api:verify` buys them, so publish them for the run and unpublish them again afterwards (ask first: shoppers on this database would see them).
- Stopping a background `npx next start` can leave its `node` process holding the port: check the port, confirm the process is yours, then stop it.
- **Razorpay test keys:** regenerating a key in the dashboard kills the previous pair immediately; a stale pair gives `401 Authentication failed` at checkout (shoppers see "We couldn't start the payment"; the real reason is in `payments.failure_reason`). Don't whitelist IPs (Vercel has none). `next dev` reads `.env.local` once: restart it after any change. Check keys by variable name/length/fingerprint only, never print values.
- **Production** is live at `https://www.superwalls.in` (Vercel `bom1`, Supabase Mumbai `ap-south-1`, Razorpay live keys, R2 images). **Vercel's `SUPABASE_DB_URL` must be the transaction pooler (port 6543)**: the session pooler allows 15 clients in total and frozen serverless instances exhaust it (`EMAXCONNSESSION` breaks admin, checkout and tracking while cached pages still look fine). Keep `.env.local`, migrations and verify scripts on the session pooler (5432). Never print or ask for the connection string; env-var edits on Vercel need a redeploy. One super admin exists. Delivery and contact details are entered; the legal and policy pages are not published yet.
- **Live-site tests:** admin login is rate limited (8 per 10 minutes per IP and email). Don't clear counters or mint tokens to get around it; wait. The live site still shows test orders and the Super Sponge priced at Rs 1 (set in the admin on 2026-12-02): don't "fix" prices or data without being asked.
- **No load testing of the live site** (Vercel allows it only on Enterprise). Use a local production build, and a separate Supabase project for anything that writes.
- This machine's DNS does not resolve `googletagmanager.com` or `google-analytics.com`, so Google tags cannot be confirmed from here.
- Local audit and plan reports (`prompts/arch_*`, `prompts/cloudflarev1*`, `prompts/checkout_*`, `prompts/ux_perf_plan.md`) are deliberately untracked; don't commit them unless the owner says so.
- **R2 uploads:** test them through `/api/admin/upload`, not only `r2:verify` (a plain script cannot see problems that exist only inside Next's `fetch`; R2 returns `411 MissingContentLength` without an explicit `Content-Length`). The upload error carries R2's short reason code (no secrets). R2 secrets: `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; plain config: `R2_PUBLIC_URL` (needed at build time), `R2_BUCKET`, `R2_ENDPOINT`.
- **Admin sessions:** a failed call to Supabase Auth must never read as "signed out" (`authUserFromTokenStrict`, the proxy's `invalid` vs `unavailable` refresh). Only a definite refusal clears the cookies.
- Windows 11; use PowerShell or Git Bash. Beware shell escaping when writing JS/SQL via heredocs; prefer the Write/Edit tools for files. Ports 3000 and 3100 are often taken by other projects here: run this app on a free port (`npm run dev -- --port 3457`) and pass `BASE_URL` to the verify scripts.
- The DB is reached through the Supabase **IPv4 session pooler** (direct host is IPv6-only) for local work; Vercel uses the transaction pooler (see Production above). The password must be URL-encoded in `SUPABASE_DB_URL`; `scripts/db-url.mjs` parses it with verified TLS using `supabase/certs/supabase-prod-ca-2021.crt`. Do not set `rejectUnauthorized: false`.
- There is no separate test database: `.env.local` points at the only Supabase project, and the verify and import scripts write to it. Never rehearse a writing script with faked services and an expected rollback (it committed once). `admin:verify` leaves its `ZZ…` coupons active, one of them ₹50,000 off: delete the ones your run created.
- `.env.local` normally has `PAYMENT_PROVIDER=razorpay`; if you switch it to `sandbox` for the verify scripts, switch it back.
- On Next 16.4.2 the first `build`/`dev` run by an agent can stop with `SecurityFatalError` (Next's upgrade notice); run it again. Don't run `next upgrade` without the owner's consent.
- Don't commit or push unless asked. Work through the 2026-12-03 blog and search-engine change is committed and pushed to `main`; later changes may be uncommitted, so check `git status` before starting, preserve them (see handover.md) and keep new changes in small commits when asked. `product images/` (needed to re-run the import) is deliberately untracked: don't add or delete it without the owner's say-so.

## Keeping docs current

When behaviour changes, update in the same change: README (user-facing usage), Architecture.md (design/flows/security), handover.md (status, decisions, next steps, "last updated" date). Check numbers before quoting them (verification counts, route lists).
