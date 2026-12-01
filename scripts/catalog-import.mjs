// Uploads the pictures in "product images" and creates / updates the products that use them.
// Pictures go to Cloudflare R2 when its key pair is set in .env.local, otherwise to Cloudinary.
// Usage: npm run catalog:import -- --dry-run                 (checks files only, changes nothing)
//        npm run catalog:import -- --stock 50 [--hide-demo]  (stock applies to NEW products only)
// Safe to re-run: pictures are replaced in place, product text and price are refreshed, stock is never overwritten.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { pgConfig } from "./db-url.mjs";
import { CATEGORIES, PRODUCTS } from "./catalog-products.mjs";
import { createR2Store } from "./catalog-r2.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
process.chdir(ROOT);
const IMAGE_ROOT = join(ROOT, "product images");
const CLOUD_FOLDER = "superwalls/products";
/** Widths `next/image` asks for on this storefront; requested once so no visitor waits for them to be generated. */
const WARM_WIDTHS = [64, 128, 256, 384, 640, 750, 828, 1080, 1200];

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const hideDemo = args.includes("--hide-demo");
const stockArg = args[args.indexOf("--stock") + 1];
const stock = args.includes("--stock") ? Number(stockArg) : null;

function fail(message) {
  console.error(message);
  process.exit(1);
}

// ---------------------------------------------------------------- check the files against the catalog
const files = new Map(); // content hash -> picture
for (const product of PRODUCTS) {
  const dir = join(IMAGE_ROOT, product.folder);
  if (!existsSync(dir)) fail(`Missing folder: product images/${product.folder}`);
  const listed = product.images.map(([file]) => file);
  const unused = readdirSync(dir).filter((file) => !listed.includes(file));
  if (unused.length) fail(`Not listed in catalog-products.mjs, folder ${product.folder}: ${unused.join(", ")}`);
  product.pictures = product.images.map(([file, alt]) => {
    const path = join(dir, file);
    if (!existsSync(path)) fail(`Missing picture: product images/${product.folder}/${file}`);
    const bytes = readFileSync(path);
    const hash = createHash("sha256").update(bytes).digest("hex");
    if (!files.has(hash)) {
      const name = file.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      // Price posters are named after their price; shared pictures keep one id whichever folder is read first.
      files.set(hash, { file, path, bytes, publicId: `${CLOUD_FOLDER}/${name}` });
    }
    return { hash, alt };
  });
}
const publicIds = [...files.values()].map((picture) => picture.publicId);
if (new Set(publicIds).size !== publicIds.length) fail("Two different pictures would get the same storage name; rename one file.");

console.log(`${PRODUCTS.length} products, ${PRODUCTS.reduce((n, p) => n + p.pictures.length, 0)} picture uses, ${files.size} distinct files`);
for (const p of PRODUCTS) console.log(`  ₹${p.folder.padEnd(4)} ${p.name}  (${p.pictures.length} pictures)`);
if (dryRun) process.exit(0);

// ---------------------------------------------------------------- settings
const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
}
const setting = (name) => (process.env[name] || env[name] || "").trim();
// The same switch as admin uploads: R2 once either half of its key pair is set.
const useR2 = Boolean(setting("R2_ACCESS_KEY_ID") || setting("R2_SECRET_ACCESS_KEY"));
const required = useR2
  ? ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PUBLIC_URL"]
  : ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
const missing = required.filter((name) => !setting(name));
if (missing.length) fail(`Set these in .env.local first: ${missing.join(", ")}`);
if (stock === null || !Number.isInteger(stock) || stock < 0 || stock > 1_000_000) fail("Give the opening stock for new products: --stock <number>");
const cloud = setting("CLOUDINARY_CLOUD_NAME");
if (!useR2 && !/^[A-Za-z0-9_-]+$/.test(cloud)) fail("CLOUDINARY_CLOUD_NAME doesn't look like a cloud name.");

// ---------------------------------------------------------------- upload
async function uploadToCloudinary(picture) {
  const params = { overwrite: "true", invalidate: "true", public_id: picture.publicId, timestamp: String(Math.floor(Date.now() / 1000)) };
  const toSign = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join("&");
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) form.set(key, value);
  form.set("api_key", setting("CLOUDINARY_API_KEY"));
  form.set("signature", createHash("sha1").update(toSign + setting("CLOUDINARY_API_SECRET")).digest("hex"));
  form.set("file", new Blob([picture.bytes]), picture.file);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: form, signal: AbortSignal.timeout(120_000) });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.public_id) fail(`Cloudinary refused ${picture.file} (${response.status}): ${body?.error?.message ?? "no details"}`);
  // Product pictures are shown in a square: pad other shapes so nothing is cut off.
  const square = Math.abs(body.width - body.height) <= 2 ? "" : "c_pad,ar_1:1,b_auto/";
  return `https://res.cloudinary.com/${cloud}/image/upload/${square}f_auto,q_auto/v${body.version}/${body.public_id}.${body.format}`;
}

async function publishToCloudinary() {
  console.log("\nUploading to Cloudinary");
  for (const picture of files.values()) {
    picture.url = await uploadToCloudinary(picture);
    console.log(`  ${picture.file} -> ${picture.publicId}`);
  }

  console.log("\nPreparing common sizes");
  let warmed = 0;
  const warmFailures = [];
  await Promise.all(
    [...files.values()].map(async (picture) => {
      for (const width of WARM_WIDTHS) {
        const url = picture.url.replace("f_auto,q_auto/", `f_auto,q_auto,c_limit,w_${width}/`);
        const response = await fetch(url, { headers: { Accept: "image/avif,image/webp,image/*" } });
        await response.arrayBuffer();
        if (response.ok) warmed++;
        else warmFailures.push(`${response.status} ${url}`);
      }
    }),
  );
  console.log(`  ${warmed} ready`);
  if (warmFailures.length) fail(`Some pictures can't be delivered, so the database was not changed:\n  ${warmFailures.slice(0, 5).join("\n  ")}`);
}

async function publishToR2() {
  console.log("\nUploading to Cloudflare R2");
  try {
    const upload = createR2Store(setting);
    for (const picture of files.values()) {
      picture.url = await upload(picture);
      console.log(`  ${picture.file} -> ${picture.url}`);
    }
  } catch (error) {
    fail(`The database was not changed. ${error.message}`);
  }
}

await (useR2 ? publishToR2() : publishToCloudinary());

// ---------------------------------------------------------------- database
const db = new pg.Client(pgConfig());
await db.connect();
try {
  await db.query("begin");
  const categoryIds = {};
  for (const category of CATEGORIES) {
    await db.query("insert into categories (name, slug, sort_order) values ($1,$2,$3) on conflict (slug) do nothing", [category.name, category.slug, category.sortOrder]);
    categoryIds[category.slug] = (await db.query("select id from categories where slug = $1", [category.slug])).rows[0].id;
  }
  console.log("\nSaving products");
  for (const [index, product] of PRODUCTS.entries()) {
    const images = JSON.stringify(product.pictures.map(({ hash, alt }) => ({ src: files.get(hash).url, alt })));
    const values = [product.id, product.name, product.tagline, product.description, product.unit, Number(product.folder) * 100, images, categoryIds[product.category]];
    const existing = (await db.query("select 1 from products where id = $1 for update", [product.id])).rowCount;
    if (existing) {
      await db.query("update products set name=$2, tagline=$3, description=$4, unit=$5, price_paise=$6, images=$7::jsonb, category_id=$8 where id=$1", values);
    } else {
      // Listed before any earlier products, cheapest first.
      await db.query(
        `insert into products (id, name, tagline, description, unit, price_paise, images, category_id, stock, is_active, is_demo, sort_order)
         values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,true,false,$10)`,
        [...values, stock, index - PRODUCTS.length],
      );
      if (stock > 0) {
        await db.query(
          "insert into inventory_movements (product_id, kind, quantity_before, quantity_change, quantity_after, reason) values ($1,'restock',0,$2,$2,'Opening stock')",
          [product.id, stock],
        );
      }
    }
    console.log(`  ${existing ? "updated" : "created"} ${product.id}`);
  }
  if (hideDemo) {
    const hidden = await db.query("update products set is_active = false where is_demo and is_active");
    console.log(`  unpublished ${hidden.rowCount} demo products`);
  }
  await db.query("commit");
  console.log("\nDone.");
} catch (error) {
  await db.query("rollback");
  console.error("Database changes were rolled back:", error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
