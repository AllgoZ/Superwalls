"use client";

import Link from "next/link";
import { PackageOpen } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/common/states";
import { useServiceQuery } from "@/lib/hooks/use-service-query";
import { getOrders } from "@/lib/services/orders";
import type { Order } from "@/lib/types";
import { OrderCard } from "./order-card";

/**
 * Real orders are the ones with money behind them (paid, or refunded afterwards, including paid-then-cancelled ones the
 * customer needs to see). Of the unpaid attempts only the newest one that can still be paid is shown, so failed and
 * abandoned tries never look like orders. Newest first, as the server returns them.
 */
function visibleOrders(orders: Order[]): Order[] {
  const awaiting = orders.find(
    (order) => order.status === "pending_payment" && (order.paymentStatus === "pending" || order.paymentStatus === "initiated"),
  );
  const paid = orders.filter((order) => order.paymentStatus === "paid" || order.paymentStatus === "refunded" || order.paymentStatus === "partially_refunded");
  return awaiting ? [awaiting, ...paid] : paid;
}

export function OrdersList() {
  const orders = useServiceQuery(getOrders);

  if (orders.status === "loading") return <ListSkeleton rows={3} rowClassName="h-44" />;
  if (orders.status === "error") return <ErrorState onRetry={orders.reload} />;

  const visible = visibleOrders(orders.data ?? []);
  if (visible.length === 0) {
    return (
      <EmptyState
        icon={<PackageOpen />}
        title="No orders yet"
        description="When you place an order, it will show up here so you can follow its progress."
        action={
          <Link href="/#products" className={buttonVariants({ size: "lg" })}>
            Start Shopping
          </Link>
        }
      />
    );
  }

  return (
    <ul className="grid gap-3 md:grid-cols-2" aria-label="Your orders">
      {visible.map((order) => (
        <li key={order.id}>
          <OrderCard order={order} />
        </li>
      ))}
    </ul>
  );
}
