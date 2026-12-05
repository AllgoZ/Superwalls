import "server-only";
import type { WhatsAppNotificationType, WhatsAppStatus } from "@/lib/whatsapp/types";
import { query, queryOne } from "../../db";
import { assertCan, type AdminContext } from "../session";

export interface AdminWhatsAppMessage {
  id: string;
  type: WhatsAppNotificationType;
  status: WhatsAppStatus;
  sentAt: string | null;
  error: string | null;
  metaMessageId: string | null;
  attempts: number;
}

export interface AdminWhatsAppLog {
  optedIn: boolean;
  messages: AdminWhatsAppMessage[];
}

/** Returns null when the log can't be read (migration 0011 not applied yet), so the order page still renders. */
export async function getWhatsAppLog(admin: AdminContext, orderId: string): Promise<AdminWhatsAppLog | null> {
  assertCan(admin, "orders.read");
  try {
    const order = await queryOne<{ whatsapp_opt_in: boolean }>("select whatsapp_opt_in from orders where id = $1", [orderId]);
    const rows = await query<{
      id: string; notification_type: WhatsAppNotificationType; status: WhatsAppStatus; sent_at: string | null;
      error_code: string | null; error_message: string | null; meta_message_id: string | null; attempt_count: number;
    }>(
      `select id, notification_type, status, sent_at, error_code, error_message, meta_message_id, attempt_count
       from whatsapp_messages where order_id = $1 order by created_at`,
      [orderId],
    );
    return {
      optedIn: order?.whatsapp_opt_in === true,
      messages: rows.map((r) => ({
        id: r.id,
        type: r.notification_type,
        status: r.status,
        sentAt: r.sent_at,
        error: r.error_message ? `${r.error_message}${r.error_code ? ` (${r.error_code})` : ""}` : null,
        metaMessageId: r.meta_message_id,
        attempts: r.attempt_count,
      })),
    };
  } catch {
    return null;
  }
}
