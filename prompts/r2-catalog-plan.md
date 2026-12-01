# Product catalog on Cloudflare R2: plan

**Date:** 2026-12-01 · **Replaces:** the Cloudinary route in [cloudinary-plan.md](cloudinary-plan.md) · **Scope:** publish the six products in `product images/`, with their pictures stored in the R2 bucket `superwalls` and served from `https://images.superwalls.in`. No change to application code, the database schema, checkout, payments or the admin panel.

## Where each thing is stored

| Data | Stored in | Why |
|---|---|---|
| Picture files | R2, `products/catalog/` | Public delivery through the custom domain |
| Names, text, prices, stock, categories, picture URLs | Supabase | The storefront, checkout and admin panel already read them from there |

## Products (folder name = price, checked against each poster)

| Price | Product | Category | Pictures |
|---|---|---|---|
| ₹149 | Super Sponge – Pack of 2 | Super Sponge | 3 |
| ₹299 | Wall Protection Film – 1 Roll | Wall Protection Film | 2 |
| ₹399 | Combo: 1 Film Roll + 2 Sponges | Combo Packs | 3 |
| ₹499 | Wall Protection Film – 2 Rolls | Wall Protection Film | 2 |
| ₹599 | Combo: 2 Film Rolls + 2 Sponges | Combo Packs | 3 |
| ₹899 | Combo: 4 Film Rolls + 2 Free Sponges | Combo Packs | 3 |

16 picture uses, 12 distinct files (the usage guide is shared by five products and uploaded once).

## Changes

| File | Change |
|---|---|
| `scripts/catalog-r2.mjs` | New: prepares a picture, uploads it with a signed request, confirms it is publicly readable |
| `scripts/catalog-import.mjs` | Uses R2 when the R2 credentials are set (same switch as admin uploads); otherwise Cloudinary, as before. Product and database steps unchanged |
| Documentation | README, Architecture, CLAUDE.md, handover |

Not changed: anything under `src/`, `next.config.ts`, `package.json`, `supabase/`, `.env.local`. The app already accepts and displays pictures under `R2_PUBLIC_URL`.

## Picture handling

- Square JPEG posters are uploaded byte for byte.
- PNG photographs are converted to WebP (quality 90) to cut their size.
- The two landscape photographs (₹149 and ₹899) get bands in their edge colour to become square, because the storefront would otherwise crop their sides.
- Object names include a hash of the content and are cached as immutable. A changed picture gets a new URL; old objects are never deleted.
- Resizing for each screen is done by the Next.js image optimiser.
- Image processing uses `sharp`, which is already installed as part of Next.js.

## Execution

1. `npm run r2:verify`: connection, public delivery, anonymous writes refused.
2. `npm run catalog:import -- --dry-run`: files match the catalog.
3. Preview the processed pictures locally.
4. `npm run catalog:import -- --stock 100 --hide-demo`: upload and verify every picture first, then change the database in one transaction. If any picture fails, the database is left alone.
5. Check the database, the public picture URLs and the storefront.
6. `typecheck`, `lint`, `build`.

Stock of 100 per new product and hiding the demo products are the owner's recorded choices (handover §11).

## Rollback

- In the admin panel, publish the demo products again and unpublish or archive the six new ones. Nothing is deleted.
- Uploaded pictures can stay in the bucket; nothing shows them unless a product points to them.

## Re-running

Re-running overwrites each of the six products' name, tagline, description, unit, price, category and pictures with `scripts/catalog-products.mjs`, so admin-panel edits to those fields are lost. Stock, published state and sort order are left alone.

## Result (2026-12-01)

| Step | Outcome |
|---|---|
| `r2:verify` | 13 passed |
| Dry run | 6 products, 16 picture uses, 12 distinct files |
| Import | 12 pictures uploaded and read back; 6 products and 3 categories created; 6 demo products unpublished |
| Read-only data and picture checks | 61 passed; the 12 pictures total about 1.8 MB |
| Local production server | Home and 6 product pages 200; 12 of 12 pictures resized by `/_next/image` |
| Headless Chrome, phone width | Home, one product page and cart: no broken pictures or page errors |
| `typecheck`, `lint`, `build` | Clean (the first build stopped with Next's upgrade notice; the retry passed) |

Not tried: checkout of a new product, saving one in the admin panel, an admin upload to R2, tablet and desktop layouts, a deployed environment.

## Before launch

- Done after the import, at the owner's request: the fixed "Demo price" line was removed from the product page.
- Fix the misspelled roll labels in the ₹399 and ₹499 posters, then re-run the import.
- Set `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_PUBLIC_URL` in the hosting environment before building.
