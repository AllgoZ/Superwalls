import "server-only";
import { supabaseConfig } from "../auth";
import { ApiError } from "../errors";
import { putR2Object, r2PublicPrefix, r2UploadsEnabled } from "../r2";

export const CATALOG_BUCKET = "catalog";
export const UPLOAD_FOLDERS = ["products", "banners", "categories", "branding"] as const;
export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Public prefix of the legacy Supabase Storage bucket. Existing references to it stay valid. */
export function publicCatalogPrefix(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  return base ? `${base}/storage/v1/object/public/${CATALOG_BUCKET}/` : null;
}

/** Our own Cloudinary cloud (catalog pictures imported by scripts/catalog-import.mjs). Other clouds are refused. */
function cloudinaryPrefix(): string | null {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  return cloud ? `https://res.cloudinary.com/${cloud}/image/upload/` : null;
}

/** Every origin an image reference may point at: R2, the Supabase bucket, our Cloudinary cloud. */
function allowedImagePrefixes(): string[] {
  return [r2PublicPrefix(), publicCatalogPrefix(), cloudinaryPrefix()].filter((prefix): prefix is string => prefix !== null);
}

/** Dot segments, query/fragment, backslashes, encoded slashes/dots and whitespace/control characters never appear in our keys. */
const UNSAFE_URL = /\.\.|[?#\\\s\u0000-\u001f]|%2e|%2f|%5c/i;

/**
 * Image references are stored as plain strings, so they are checked before they reach the database:
 * only our own public storage (R2, the Supabase bucket, our Cloudinary cloud) or the storefront's bundled /products assets.
 * This keeps the catalog from being pointed at arbitrary third-party hosts (tracking pixels, mixed content, hot-linked files).
 */
export function assertAllowedImageUrl(src: string): void {
  const ok =
    !UNSAFE_URL.test(src) &&
    (/^\/products\/[\w.-]+$/.test(src) || allowedImagePrefixes().some((prefix) => src.startsWith(prefix) && src.length > prefix.length));
  if (!ok) throw new ApiError("VALIDATION", "Images must be uploaded through the admin panel.");
}

export function assertAllowedImageUrls(images: { src: string }[]): void {
  for (const image of images) assertAllowedImageUrl(image.src);
}

/**
 * Persists one validated image and returns its public URL. New uploads go to Cloudflare R2 when it is configured
 * (see r2.ts); otherwise they use Supabase Storage with the admin's own session token, as before.
 */
export async function storeImage(options: {
  path: string;
  type: { mime: string };
  bytes: Uint8Array<ArrayBuffer>;
  adminToken: string | null;
}): Promise<string> {
  const { path, type, bytes, adminToken } = options;
  if (r2UploadsEnabled()) return putR2Object(path, bytes, type.mime);

  // Supabase Storage fallback. Storage's row-level policy `catalog_staff_insert` is a second, independent gate here.
  const prefix = publicCatalogPrefix();
  if (!adminToken || !prefix) throw new ApiError("UNAUTHENTICATED", "Please sign in again.");
  const { url, key } = supabaseConfig();
  const response = await fetch(`${url}/storage/v1/object/${CATALOG_BUCKET}/${path}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${adminToken}`,
      "Content-Type": type.mime,
      "x-upsert": "false",
      "cache-control": "max-age=31536000",
    },
    body: bytes,
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("[upload] storage rejected the upload:", response.status);
    throw new ApiError(response.status === 401 || response.status === 403 ? "FORBIDDEN" : "INTERNAL", "The image couldn't be saved. Please try again.");
  }
  return `${prefix}${path}`;
}

/** Identifies an image by its first bytes, so a renamed .exe or HTML file cannot pass as a picture. */
export function sniffImage(bytes: Uint8Array): { mime: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}
