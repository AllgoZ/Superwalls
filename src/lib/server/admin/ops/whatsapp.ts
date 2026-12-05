import "server-only";
import { z } from "zod";
import { queryOne } from "../../db";
import { ApiError } from "../../errors";
import { enforceRateLimit } from "../../http";
import { dispatchWhatsApp } from "../../whatsapp/dispatch";
import { defineOp } from "../op";

export const whatsappOps = [
  defineOp({
    name: "orders.retryWhatsapp",
    permission: "orders.update",
    input: z.object({ messageId: z.uuid() }),
    async run({ admin }, input) {
      await enforceRateLimit("whatsapp-retry", admin.userId, 20, 60);
      // Only a message that failed or was skipped can be queued again, so a sent one is never repeated.
      const row = await queryOne<{ order_id: string; notification_type: string }>(
        `update whatsapp_messages m set status = 'pending', next_attempt_at = now(), queued_at = now(),
           error_code = null, error_message = null, meta_message_id = null
         from orders o
         where m.id = $1 and o.id = m.order_id and m.status in ('failed', 'skipped')
           and (o.order_status <> 'cancelled' or m.notification_type = 'order_cancelled')
         returning m.order_id, m.notification_type`,
        [input.messageId],
      );
      if (!row) throw new ApiError("CONFLICT", "That message can't be sent again.");
      await dispatchWhatsApp(row.order_id);
      const result = await queryOne<{ status: string; error_message: string | null }>("select status, error_message from whatsapp_messages where id = $1", [input.messageId]);
      return { orderId: row.order_id, type: row.notification_type, status: result?.status ?? "pending", error: result?.error_message ?? null };
    },
    audit: (_input, result) => ({
      action: "order.whatsapp_retry",
      entityType: "order",
      entityId: result.orderId,
      summary: `Retried the WhatsApp message "${result.type.replace(/_/g, " ")}": ${result.status}`,
    }),
  }),
];
