"use client";

import { RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminCall } from "@/lib/admin/client";
import { PermissionGuard } from "./admin-provider";
import { useAdminAction } from "./use-admin-action";

export function WhatsAppRetryButton({ messageId }: { messageId: string }) {
  const { run, busy } = useAdminAction();

  async function retry() {
    const result = await run(() => adminCall<{ status: string; error: string | null }>("orders.retryWhatsapp", { messageId }));
    if (!result) return;
    if (result.status === "sent") toast.success("WhatsApp message sent");
    else toast.info(result.error ?? "The message is queued and will be sent shortly.");
  }

  return (
    <PermissionGuard permission="orders.update">
      <Button size="sm" variant="outline" onClick={retry} disabled={busy} className="print:hidden">
        <RotateCw aria-hidden /> Retry
      </Button>
    </PermissionGuard>
  );
}
