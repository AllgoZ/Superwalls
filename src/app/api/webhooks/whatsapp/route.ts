import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { ApiError } from "@/lib/server/errors";
import { handle, json } from "@/lib/server/http";
import { applyStatusWebhook, isValidSignature } from "@/lib/server/whatsapp/webhook";

const MAX_BODY_BYTES = 256_000;

/** Meta's one-time check of the callback URL: echo the challenge when the verify token matches. */
export function GET(request: Request) {
  return handle(async () => {
    await connection(); // always runs at request time, never prerendered
    const token = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();
    const params = new URL(request.url).searchParams;
    const provided = Buffer.from(params.get("hub.verify_token") ?? "");
    const expected = Buffer.from(token ?? "");
    if (!token || params.get("hub.mode") !== "subscribe" || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new ApiError("FORBIDDEN", "Verification failed.");
    }
    return new Response(params.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  });
}

/** Delivery status updates. The signature is checked over the raw body before anything is parsed. */
export function POST(request: Request) {
  return handle(async () => {
    const secret = process.env.WHATSAPP_APP_SECRET?.trim();
    if (!secret) throw new ApiError("NOT_FOUND", "Not found.");
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) throw new ApiError("VALIDATION", "Payload too large.");
    if (!isValidSignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
      throw new ApiError("INVALID_SIGNATURE", "Invalid signature.");
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new ApiError("VALIDATION", "Request body must be JSON.");
    }
    const applied = await applyStatusWebhook(body, process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
    return json({ received: true, applied });
  });
}
