# Product catalog on Cloudinary: plan

**Date:** 2026-11-30 · **Scope:** publish the six products in `product images/` with their pictures served from Cloudinary. No change to checkout, payments, the database schema or the admin upload path.

## Products (folder name = price)

| Folder | Product | Pictures |
|---|---|---|
| 149 | Super Sponge – Pack of 2 | 3 |
| 299 | Wall Protection Film – 1 Roll | 2 |
| 399 | Combo: 1 Film Roll + 2 Sponges | 3 |
| 499 | Wall Protection Film – 2 Rolls | 2 |
| 599 | Combo: 2 Film Rolls + 2 Sponges | 3 |
| 899 | Combo: 4 Film Rolls + 2 Free Sponges | 3 |

16 picture uses, 12 distinct files (the usage guide is identical in five folders and is uploaded once). Categories: Combo Packs, Wall Protection Film, Super Sponge. The price poster is each product's main picture.

## Changes

| File | Change |
|---|---|
| `scripts/catalog-products.mjs` | new: names, text, picture order |
| `scripts/catalog-import.mjs` (`npm run catalog:import`) | new: signed upload to Cloudinary, then create/update categories and products. Safe to re-run; never overwrites stock |
| `src/lib/cloudinary.ts` | new: builds the resized delivery URL |
| `src/components/common/product-image.tsx` | Cloudinary pictures load straight from its CDN at the size needed (`f_auto,q_auto,w_…`) |
| `src/lib/server/admin/media.ts` | allow-list also accepts **our own** Cloudinary cloud, so staff can edit these products |
| `next.config.ts`, `.env.example` | image host and variable names |

## Speed

- Pictures go browser → Cloudinary CDN, without passing through the Next.js image server.
- Format (AVIF/WebP) and quality are chosen automatically; each screen downloads only the width it needs.
- The import requests the common sizes once so the first visitor doesn't wait for them to be generated.
- Landscape pictures are padded to square so nothing is cut off.

## Credentials

`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` in `.env.local`. Only the import script uses the key and secret; the app needs only the cloud name.

## Not included

Admin panel uploads still go to Supabase Storage (or R2).
