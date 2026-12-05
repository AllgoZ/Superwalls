import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { ApiError } from "@/lib/server/errors";
import { handle, json } from "@/lib/server/http";
import { dispatchWhatsApp } from "@/lib/server/whatsapp/dispatch";

/**
 * Sends queued WhatsApp messages that are due, including retries after a temporary failure.
 * Requires `Authorization: Bearer $CRON_SECRET`; disabled (404) when CRON_SECRET is unset.
 */
export function GET(request: Request) {
  return handle(async () => {
    await connection(); // always runs at request time, never prerendered
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new ApiError("NOT_FOUND", "Not found.");
    const provided = Buffer.from(request.headers.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${secret}`);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new ApiError("UNAUTHENTICATED", "Unauthorized.");
    }
    return json(await dispatchWhatsApp());
  });
}
