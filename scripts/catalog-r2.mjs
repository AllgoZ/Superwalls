// The Cloudflare R2 side of catalog-import.mjs: prepares a picture, uploads it and confirms shoppers can read it.
import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

const KEY_PREFIX = "products/catalog";
const IMMUTABLE = "public, max-age=31536000, immutable";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const timeout = () => AbortSignal.timeout(60_000);

/**
 * The storefront shows pictures in a square and crops whatever sticks out, so other shapes are padded.
 * A JPEG that is already square is uploaded untouched; everything else becomes WebP.
 */
export async function prepareImage(bytes) {
  const { default: sharp } = await import("sharp");
  const { width, height, format } = await sharp(bytes).metadata();
  const square = Math.abs(width - height) <= 2;
  if (square && format === "jpeg") return { body: bytes, ext: "jpg", type: "image/jpeg" };

  let image = sharp(bytes);
  if (!square) {
    const side = Math.max(width, height);
    const left = Math.floor((side - width) / 2);
    const top = Math.floor((side - height) / 2);
    // The bands continue the outermost pixels, softened; the picture itself is laid back on top unchanged.
    const extended = await sharp(bytes)
      .extend({ left, top, right: side - width - left, bottom: side - height - top, extendWith: "copy" })
      .png()
      .toBuffer();
    const backdrop = await sharp(extended).blur(30).png().toBuffer();
    image = sharp(backdrop).composite([{ input: bytes, left, top }]);
  }
  return { body: await image.webp({ quality: 90 }).toBuffer(), ext: "webp", type: "image/webp" };
}

/** Returns `upload(picture) -> public URL`. Throws, without echoing any credential, when something is wrong. */
export function createR2Store(setting) {
  const endpoint = new URL(setting("R2_ENDPOINT"));
  const bucket = setting("R2_BUCKET") || endpoint.pathname.split("/").filter(Boolean)[0];
  const base = new URL(setting("R2_PUBLIC_URL"));
  if (!bucket) throw new Error("Set R2_BUCKET in .env.local.");
  if (endpoint.protocol !== "https:" || base.protocol !== "https:" || base.search || base.hash) {
    throw new Error("R2_ENDPOINT and R2_PUBLIC_URL must be plain https URLs.");
  }
  const publicPrefix = `${base.origin}${base.pathname.replace(/\/+$/, "")}`;
  const client = new AwsClient({ accessKeyId: setting("R2_ACCESS_KEY_ID"), secretAccessKey: setting("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto" });

  return async function upload(picture) {
    const { body, ext, type } = await prepareImage(picture.bytes);
    const digest = sha256(body);
    // The content hash makes the name unique to these bytes, which is what makes "immutable" caching safe.
    const key = `${KEY_PREFIX}/${picture.publicId.split("/").pop()}-${digest.slice(0, 12)}.${ext}`;

    const put = await client.fetch(`${endpoint.origin}/${encodeURIComponent(bucket)}/${key}`, {
      method: "PUT",
      headers: { "Content-Type": type, "Cache-Control": IMMUTABLE, "X-Amz-Content-Sha256": digest },
      body,
      signal: timeout(),
    });
    if (!put.ok) {
      const code = (await put.text().catch(() => "")).match(/<Code>([^<]{1,60})<\/Code>/)?.[1] ?? "no details";
      throw new Error(`R2 refused ${picture.file} (${put.status}): ${code}`);
    }

    const url = `${publicPrefix}/${key}`;
    const read = await fetch(url, { signal: timeout() });
    const received = Buffer.from(await read.arrayBuffer());
    if (!read.ok || !(read.headers.get("content-type") ?? "").startsWith(type) || sha256(received) !== digest) {
      throw new Error(`${picture.file} was uploaded but can't be read correctly at ${url} (${read.status})`);
    }
    return url;
  };
}
