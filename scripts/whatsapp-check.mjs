// Read-only check of the WhatsApp Cloud API connection: number, webhook subscription and message templates.
// Sends nothing and prints no credential. Usage: npm run whatsapp:check
import { setDefaultResultOrder } from "node:dns";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { loadEnvLocal } from "./db-url.mjs";

// Some networks stall on IPv6 to Meta with Node's short default attempt timeout.
setDefaultResultOrder("ipv4first");
setDefaultAutoSelectFamilyAttemptTimeout(5000);

const env = { ...loadEnvLocal(), ...process.env };
const names = ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID", "WHATSAPP_API_VERSION"];
const missing = names.filter((name) => !env[name]);
if (missing.length) {
  console.error(`Missing in .env.local: ${missing.join(", ")}`);
  process.exit(1);
}
const [token, phoneId, wabaId, version] = names.map((name) => env[name]);

async function get(path) {
  const response = await fetch(`https://graph.facebook.com/${version}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${body.error?.message ?? "request failed"}`.replaceAll(token, "<token>"));
  return body;
}

const phone = await get(`${phoneId}?fields=status,quality_rating,messaging_limit_tier`);
console.log(`Number: ${phone.status}, quality ${phone.quality_rating}, limit ${phone.messaging_limit_tier ?? "n/a"}`);
console.log(`Apps subscribed for webhooks: ${(await get(`${wabaId}/subscribed_apps`)).data.length}`);

const templates = (await get(`${wabaId}/message_templates?fields=name,language,status,category,parameter_format,components&limit=100`)).data;
console.log(`Templates: ${templates.length}`);
for (const t of templates) {
  console.log(`\n${t.name}  [${t.language}]  ${t.status}  ${t.category}  ${t.parameter_format ?? ""}`);
  for (const part of t.components) {
    if (part.text) console.log(`  ${part.type}: ${part.text.replaceAll("\n", "\n        ")}`);
    for (const button of part.buttons ?? []) console.log(`  BUTTON ${button.type}: ${button.text}${button.url ? ` -> ${button.url}` : ""}`);
  }
}
for (const name of ["WHATSAPP_APP_SECRET", "WHATSAPP_WEBHOOK_VERIFY_TOKEN", "WHATSAPP_TEST_RECIPIENTS"]) {
  console.log(`${name}: ${env[name] ? "set" : "empty"}`);
}
