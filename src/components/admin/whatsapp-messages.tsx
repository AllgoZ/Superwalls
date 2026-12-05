import { formatDateTime } from "@/lib/formatters/date";
import { getWhatsAppLog } from "@/lib/server/admin/queries/whatsapp";
import type { AdminContext } from "@/lib/server/admin/session";
import { WHATSAPP_TYPE_LABEL, type WhatsAppStatus } from "@/lib/whatsapp/types";
import { AdminBadge } from "./admin-badge";
import { SectionCard } from "./table-card";
import { WhatsAppRetryButton } from "./whatsapp-retry-button";

const STATUS: Record<WhatsAppStatus, { label: string; tone: "neutral" | "info" | "success" | "danger" }> = {
  pending: { label: "Queued", tone: "neutral" },
  sending: { label: "Sending", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  delivered: { label: "Delivered", tone: "success" },
  read: { label: "Read", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  skipped: { label: "Not sent", tone: "neutral" },
};

/** The WhatsApp notifications of one order, for the admin order page. */
export async function WhatsAppMessages({ admin, orderId }: { admin: AdminContext; orderId: string }) {
  const log = await getWhatsAppLog(admin, orderId);

  return (
    <SectionCard title="WhatsApp messages">
      {!log ? (
        <p className="text-sm text-muted-foreground">The message log isn&apos;t set up yet.</p>
      ) : log.messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {log.optedIn ? "No messages yet." : "The customer didn't opt in to WhatsApp updates for this order."}
        </p>
      ) : (
        <ul className="divide-y">
          {log.messages.map((message) => (
            <li key={message.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
              <p className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">
                {WHATSAPP_TYPE_LABEL[message.type]}
                <AdminBadge tone={STATUS[message.status].tone}>{STATUS[message.status].label}</AdminBadge>
              </p>
              {message.sentAt ? <p className="text-xs text-muted-foreground">Sent {formatDateTime(message.sentAt)}</p> : null}
              {message.error ? <p className="text-xs text-muted-foreground">{message.error}</p> : null}
              {message.metaMessageId ? <p className="font-mono text-xs break-all text-muted-foreground">{message.metaMessageId}</p> : null}
              {message.status === "failed" || message.status === "skipped" ? <WhatsAppRetryButton messageId={message.id} /> : null}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
