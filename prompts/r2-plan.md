# Cloudflare R2 media storage – implementation plan

Owner: project lead (Claude Code session, 2026-11-16). Rules: [../CLAUDE.md](../CLAUDE.md). Status of each stage is kept in [../handover.md](../handover.md).

> **Open decision (2026-11-16):** whether R2 or Supabase Storage should be the production image store is not settled. The trade-offs and the recommendation (Supabase Storage as the default at this scale; R2 for free-plan/high-traffic/large-file/Cloudflare-domain cases) are in [../handover.md](../handover.md) §9 "Provider choice". The plan below stays valid because the provider is chosen by config, not code.

## 1. Goal and scope

Store product images (and the other admin-uploaded images: banners, category images, the business logo) in the **Cloudflare R2 bucket `superwalls`**, and keep the resulting public URL in Supabase, in the columns that already hold image references.

**In scope**
- Server-side upload of admin images to R2 (S3 API, SigV4), behind the existing `POST /api/admin/upload` gate.
- Public delivery of those images through an R2 public domain, rendered by `next/image` on the storefront.
- Accepting R2 URLs (and still accepting legacy Supabase Storage URLs and bundled `/products/*` assets) wherever an image reference is validated.
- Config contract, automated checks, docs, handover.

**Out of scope (deliberately)**
- Moving existing objects out of the Supabase `catalog` bucket. The demo catalog uses bundled `/products/*` assets and no real uploads exist yet; legacy URLs simply keep working. A copy-and-rewrite script is a follow-up only if real uploads turn out to exist.
- Deleting objects from R2 (the handover rule stands: order snapshots and duplicates may reference an image, so uploads are never deleted).
- Image resizing/format conversion at the edge (Cloudflare Images / Image Resizing). `next/image` already optimises on the storefront.
- Browser-direct (presigned) uploads. See decision D3.

## 2. What exists today (from the code, not assumptions)

| Piece | Today |
|---|---|
| Upload | `src/app/api/admin/upload/route.ts`: same-origin check → folder → `requireAdminApi(permission)` → rate limit → size + magic-byte sniff → `POST` to Supabase Storage **with the admin's own JWT** (Storage RLS is a second gate) → returns `{ url, path }` |
| Where the URL is saved | No new column needed. `products.images` (jsonb `[{src, alt}]`, max 10, zod `max(600)` chars), `categories.image_url`, `homepage_banners.desktop_image_url / mobile_image_url`, `store_settings.logoUrl`. `order_items.image_src` snapshots `images[0].src` at purchase |
| Validation | `assertAllowedImageUrl(s)` in `src/lib/server/admin/media.ts`: only the Supabase `catalog` public prefix or `/products/<file>`; called by the product, category, banner and settings ops |
| Rendering | Storefront uses optimised `next/image` (`product-image.tsx`, `hero-banners.tsx`); `next.config.ts` allows only the Supabase host. Admin screens use `unoptimized` |
| Tests | `scripts/admin-verify.catalog.mjs` "Image upload" section asserts a Supabase URL |

## 3. Target architecture

```
Admin browser ──multipart──▶ POST /api/admin/upload ──(validated, permission-checked)──▶ R2 (S3 API, SigV4, server-side secret)
                                   │                                                          │
                                   └──▶ { url: R2_PUBLIC_URL/products/2026/<uuid>.png }       │ public read via r2.dev / custom domain
Admin form ──products.update op──▶ assertAllowedImageUrl ──▶ products.images (Supabase)        ▼
Storefront (next/image optimiser) ◀────────── fetch image over HTTPS ◀──────────────────  R2 public domain
```

## 4. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **R2 is the store for all new admin uploads; Supabase Storage stays as a fallback and as the home of legacy URLs.** Provider is chosen by config, not a code change | Zero-risk rollout: the app keeps working before credentials exist, existing references stay valid, and CI/dev without R2 still passes |
| D2 | **Selection rule:** R2 is *enabled* when `R2_ACCESS_KEY_ID` or `R2_SECRET_ACCESS_KEY` is set. Once enabled, all five variables are required, otherwise uploads fail closed with `503 BACKEND_NOT_CONFIGURED` (naming the missing variable *names*, never values). With no credentials, uploads use Supabase Storage as before | Prevents silently writing to the wrong store on a half-finished deployment |
| D3 | **Server-side upload through our route, not presigned browser PUTs** | The route is where permission, rate limit, size and magic-byte checks live. Presigned URLs would need bucket CORS, move validation to the client and add a "confirm upload" round trip. Files are capped at 5 MB, so proxying is cheap |
| D4 | **S3 API with `aws4fetch`** (MIT, ~65 KB, no transitive dependencies) instead of `@aws-sdk/client-s3` | We need exactly one operation (PUT). The full SDK adds hundreds of packages and cold-start weight for no benefit |
| D5 | **Object key = `<folder>/<year>/<uuid>.<ext>`**, ext from sniffed bytes, never from the file name | Unchanged scheme; immutable keys let us cache for a year and never overwrite |
| D6 | **Store the full public URL** (not just the key) in the existing columns | No schema change or backfill; `order_items` snapshots and every reader keep working; matches how Supabase URLs are stored today. Moving to a new domain later is a documented bulk rewrite |
| D7 | **Allow-list of image origins** = R2 public prefix + legacy Supabase prefix + bundled `/products/*`. Reject `..`, `?`, `#`, backslashes, percent-encoded dot/slash segments | Keeps the catalog from pointing at arbitrary hosts (tracking pixels, hot-linking) |
| D8 | **All R2 settings are server-only** (no `NEXT_PUBLIC_`). The public base URL is not secret, but the client only ever receives complete URLs from the API, so it needs no variable | CLAUDE.md non-negotiable on credentials |
| D9 | **Objects are uploaded with `Cache-Control: public, max-age=31536000, immutable` and the sniffed `Content-Type`** | Safe because keys are unique and never overwritten |
| D10 | **No bucket CORS needed.** Uploads are server → R2; storefront images load as plain `<img>` through `next/image` | Smaller attack surface; nothing to misconfigure |
| D11 | **Public delivery domain:** a custom domain on the bucket (e.g. `images.<your-domain>`) for production; the `*.r2.dev` URL only for development/testing | Cloudflare rate-limits r2.dev and does not support caching/WAF there |

Security consequence of D1/D3 (called out because it removes a control): with Supabase Storage the bucket's RLS was an independent second gate. With R2 the server holds a bucket-write secret, so the **route's permission check is the only gate**. Mitigations: the token is scoped to Object Read & Write on this one bucket only, it lives only in server env, the route keeps the origin check + permission + rate limit + magic-byte validation, every upload is audited (`media.upload`), and the verify script proves anonymous writes to the endpoint and to the public URL are refused.

## 5. Configuration contract

| Variable | Secret? | Example / notes |
|---|---|---|
| `R2_ENDPOINT` | No | `https://<account-id>.r2.cloudflarestorage.com` (a trailing `/<bucket>` is tolerated and stripped) |
| `R2_BUCKET` | No | `superwalls` |
| `R2_ACCESS_KEY_ID` | **Yes** | From Cloudflare → R2 → Manage API tokens (S3 credentials) |
| `R2_SECRET_ACCESS_KEY` | **Yes** | Shown once when the token is created |
| `R2_PUBLIC_URL` | No | Public base of the bucket with no trailing slash, e.g. `https://images.example.com` or `https://pub-<hash>.r2.dev` |

Note: the S3 endpoint itself is **not** publicly readable; browsers need `R2_PUBLIC_URL`.

## 6. Work breakdown

| Stage | Deliverable | Acceptance |
|---|---|---|
| S0 | This plan; config contract in `.env.example` and `.env.local` (non-secret values only) | Reviewed; no secret in any tracked file |
| S1 | `src/lib/server/r2.ts` (server-only): config loader with D2 rules, `putR2Object`, `r2PublicPrefix` | Typecheck + lint clean; unit-exercised against a local fake S3 server |
| S2 | `media.ts`: provider-neutral `storeImage`, multi-prefix `assertAllowedImageUrl` (D7); route uses it | Existing admin-verify image checks still pass on the Supabase path |
| S3 | `next.config.ts`: add the R2 public host to `images.remotePatterns` | `next build` clean; optimiser accepts an R2 image URL |
| S4 | `scripts/r2-verify.mjs` + `npm run r2:verify`; `admin-verify.catalog.mjs` made provider-aware | Verify script runs against real R2 once credentials exist |
| S5 | Docs: README, Architecture.md, Admin-CMS.md, CLAUDE.md, handover.md | Numbers and routes checked against the code |
| S6 | Live acceptance (**blocked on credentials + public URL**): `r2:verify`, `admin:verify`, upload a product image in the admin, see it on the storefront | All green; URL visible in `products.images` |

Definition of done follows CLAUDE.md: `typecheck`, `lint`, `build`; `admin:verify` (touches `src/**/admin/**`), plus the new `r2:verify`. `db:verify`/`api:verify` are not required: no SQL and no storefront API change.

### Status (2026-11-16)

| Stage | State |
|---|---|
| S0 | Done: this plan, `.env.example`, non-secret values in `.env.local` |
| S1 | Done: `src/lib/server/r2.ts`. Signs the real body hash (`X-Amz-Content-Sha256`), not `UNSIGNED-PAYLOAD`, so R2 can reject a corrupted upload |
| S2 | Done: `media.ts` (`storeImage`, multi-prefix allow-list), upload route |
| S3 | Done: `next.config.ts` remote pattern from `R2_PUBLIC_URL` |
| S4 | Done: `scripts/r2-verify.mjs`, provider-aware `admin-verify.catalog.mjs` |
| S5 | Done: README, Architecture.md, Admin-CMS.md, CLAUDE.md, handover.md |
| S6 | **Blocked on the owner**: S3 key pair + public URL (section 8). Everything else was rehearsed end to end against a local fake S3 that verifies SigV4 independently; see handover §9 |

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Credentials pasted into chat or committed | Instruct the owner to put them straight into `.env.local`; `.env.example` has blanks; scripts print variable *names* only |
| Public URL unset or wrong → broken images | D2 makes it mandatory once R2 is enabled; `r2:verify` fetches the object back through the public URL |
| `next/image` rejects the host | S3 adds it from `R2_PUBLIC_URL` at build/start; build fails loudly on a malformed value |
| r2.dev rate limits in production | D11: custom domain before launch (handover action) |
| Cloudflare stores a wrong `Content-Type` | Type comes from sniffed bytes; verified by `r2:verify` |
| Edge cache keeps a deleted object | We never delete; keys are unique |
| Lost second gate (see §4) | Mitigations listed above; scoped token |
| Provider switch strands old URLs | D1/D7: legacy prefix stays allowed; no rewrite required |

## 8. Human actions required

1. Cloudflare → R2 → **Manage API tokens** → create an **S3 API token** with *Object Read & Write* limited to bucket `superwalls`. Put `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` into `.env.local` yourself (do not paste them into chat). Keep the token's *secret* out of git history.
2. Make the bucket publicly readable: R2 → `superwalls` → Settings → **Public access**. For development enable the `r2.dev` subdomain; for production connect a **custom domain**. Put the resulting base URL in `R2_PUBLIC_URL`.
3. Restart `npm run dev` (env is read at start), then run `npm run r2:verify`.
4. In deployed environments set the same five variables as secrets/env in the host.
