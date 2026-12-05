import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { query } from "../db";

/** Meta signs the raw body with the app secret: `X-Hub-Signature-256: sha256=<hex>`. */
export function isValidSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  const expected = Buffer.from(`sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`);
  const provided = Buffer.from(header ?? "");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

const payloadSchema = z.object({
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            statuses: z
              .array(
                z.object({
                  id: z.string().max(300),
                  status: z.string(),
                  errors: z.array(z.object({ code: z.number().optional(), title: z.string().optional() })).optional(),
                }),
              )
              .optional(),
          }),
        }),
      ),
    }),
  ),
});

/**
 * Delivery updates only ever move a message forward (sent → delivered → read), so repeated or out-of-order
 * events change nothing.
 */
const UPDATE: Record<string, string> = {
  sent: "set status = 'sent', sent_at = coalesce(sent_at, now()) where meta_message_id = $1 and status = 'sending'",
  delivered: "set status = 'delivered', delivered_at = now() where meta_message_id = $1 and status in ('sending', 'sent')",
  read: "set status = 'read', read_at = now(), delivered_at = coalesce(delivered_at, now()) where meta_message_id = $1 and status in ('sending', 'sent', 'delivered')",
  failed: "set status = 'failed', error_code = $2, error_message = $3 where meta_message_id = $1 and status in ('sending', 'sent')",
};

/** Applies the status updates of a verified webhook. Incoming customer messages are ignored. */
export async function applyStatusWebhook(body: unknown, phoneNumberId: string | undefined): Promise<number> {
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) return 0;
  let applied = 0;
  for (const { value } of parsed.data.entry.flatMap((entry) => entry.changes)) {
    if (phoneNumberId && value.metadata?.phone_number_id !== phoneNumberId) continue;
    for (const status of value.statuses ?? []) {
      const update = Object.hasOwn(UPDATE, status.status) ? UPDATE[status.status] : undefined;
      if (!update) continue;
      const error = status.errors?.[0];
      const params = status.status === "failed" ? [status.id, String(error?.code ?? ""), (error?.title ?? "Delivery failed").slice(0, 300)] : [status.id];
      const rows = await query(`update whatsapp_messages ${update} returning id`, params);
      applied += rows.length;
    }
  }
  return applied;
}
