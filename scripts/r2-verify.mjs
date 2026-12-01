// Live checks for Cloudflare R2 media storage: signed upload, public delivery, and that nobody can write without credentials.
// Reads .env.local (process env wins). Prints variable NAMES only, never values. Run: npm run r2:verify
// Needs no dev server and no database. It writes one tiny object under "_verify/" and deletes it again.
import { createHash, randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { loadEnvLocal } from "./db-url.mjs";

const env = { ...loadEnvLocal(), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("R2_"))) };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ` -> ${detail}` : ""}`);
  }
}
const section = (title) => console.log(`\n${title}`);

section("Configuration");
const required = ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PUBLIC_URL"];
const endpointPath = env.R2_ENDPOINT ? new URL(env.R2_ENDPOINT).pathname.split("/").filter(Boolean)[0] : "";
const missing = required.filter((name) => !env[name] && !(name === "R2_BUCKET" && endpointPath));
check("all R2 variables are set", missing.length === 0, `missing: ${missing.join(", ")}`);
if (missing.length > 0) {
  console.log("\nSet the missing variables in .env.local (see .env.example), then run again.");
  process.exit(1);
}

const endpoint = new URL(env.R2_ENDPOINT);
const bucket = env.R2_BUCKET || endpointPath;
const publicBase = new URL(env.R2_PUBLIC_URL);
check("endpoint is an https URL", endpoint.protocol === "https:" || endpoint.hostname === "localhost" || endpoint.hostname === "127.0.0.1");
check("public URL is an https URL with no query or fragment", (publicBase.protocol === "https:" || publicBase.hostname === "localhost" || publicBase.hostname === "127.0.0.1") && !publicBase.search && !publicBase.hash);
const publicPrefix = `${publicBase.origin}${publicBase.pathname.replace(/\/+$/, "")}`;

const client = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const wrongClient = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: `${env.R2_SECRET_ACCESS_KEY.slice(0, -4)}XXXX`, service: "s3", region: "auto" });
const key = `_verify/${randomUUID()}.png`;
const objectUrl = `${endpoint.origin}/${encodeURIComponent(bucket)}/${key}`;
const headers = { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" };
const timeout = () => AbortSignal.timeout(20_000);

section("Upload (signed, server side)");
let uploaded = false;
{
  const response = await client.fetch(objectUrl, { method: "PUT", headers, body: PNG, signal: timeout() });
  uploaded = response.ok;
  check("a signed PUT is accepted", response.ok, `${response.status} ${(await response.text()).match(/<Code>([^<]+)</)?.[1] ?? ""}`);
}

section("Public delivery");
if (uploaded) {
  const publicUrl = `${publicPrefix}/${key}`;
  const response = await fetch(publicUrl, { signal: timeout(), cache: "no-store" });
  const body = Buffer.from(await response.arrayBuffer());
  check("the object is readable at R2_PUBLIC_URL", response.status === 200, `${response.status} (is public access enabled for the bucket?)`);
  check("the bytes are identical to what was uploaded", sha(body) === sha(PNG));
  check("Content-Type is image/png", (response.headers.get("content-type") ?? "").startsWith("image/png"), response.headers.get("content-type") ?? "none");
  check("Cache-Control is long-lived and immutable", /immutable/.test(response.headers.get("cache-control") ?? ""), response.headers.get("cache-control") ?? "none");
} else {
  check("public delivery (skipped: upload failed)", false);
}

section("Write protection");
{
  const anonymous = await fetch(`${endpoint.origin}/${encodeURIComponent(bucket)}/_verify/anon-${randomUUID()}.png`, { method: "PUT", headers, body: PNG, signal: timeout() });
  check("an unsigned PUT to the S3 endpoint is refused", anonymous.status >= 400 && anonymous.status < 500, String(anonymous.status));
  const viaPublic = await fetch(`${publicPrefix}/_verify/pub-${randomUUID()}.png`, { method: "PUT", headers, body: PNG, signal: timeout() });
  check("a PUT through the public URL is refused", !viaPublic.ok, String(viaPublic.status));
  const forged = await wrongClient.fetch(`${endpoint.origin}/${encodeURIComponent(bucket)}/_verify/forged-${randomUUID()}.png`, { method: "PUT", headers, body: PNG, signal: timeout() });
  check("a PUT signed with a wrong secret is refused", forged.status === 403, String(forged.status));
  const listing = await fetch(`${publicPrefix}/`, { signal: timeout() });
  check("the public URL does not list the bucket", !(await listing.text()).includes("ListBucketResult"));
}

section("Cleanup");
if (uploaded) {
  const removed = await client.fetch(objectUrl, { method: "DELETE", signal: timeout() });
  check("the verification object was deleted", removed.status === 204 || removed.status === 200, String(removed.status));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
