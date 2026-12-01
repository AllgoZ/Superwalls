/**
 * Delivery URLs for pictures stored on Cloudinary. Stored URLs carry an `f_auto,q_auto` step (see
 * scripts/catalog-import.mjs); the loader adds the width the browser asks for to that same step.
 */
const CLOUDINARY_DELIVERY = /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//;
const AUTO_STEP = "f_auto,q_auto/";

export function isCloudinaryUrl(src: string): boolean {
  return CLOUDINARY_DELIVERY.test(src) && src.includes(AUTO_STEP);
}

/** `next/image` loader: the browser fetches straight from Cloudinary's CDN. `c_limit` never upscales. */
export function cloudinaryLoader({ src, width }: { src: string; width: number }): string {
  return src.replace(AUTO_STEP, `f_auto,q_auto,c_limit,w_${width}/`);
}
