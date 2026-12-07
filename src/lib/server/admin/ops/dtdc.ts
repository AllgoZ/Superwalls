import "server-only";
import { z } from "zod";
import { dtdcSettingsSchema, trackingNumberSchema } from "@/lib/admin/schemas/dtdc";
import { queryOne } from "../../db";
import { dtdcCallsAllowed, dtdcConfig } from "../../dtdc/client";
import { readDtdcSettings } from "../../dtdc/settings";
import { bookShipment, cancelShipment, setTrackingNumber, syncShipment } from "../../dtdc/shipments";
import { enforceRateLimit } from "../../http";
import { defineOp } from "../op";

const orderId = z.uuid();
const limit = (userId: string) => enforceRateLimit("dtdc", userId, 30, 60);

export const dtdcOps = [
  defineOp({
    name: "orders.dtdcBook",
    permission: "orders.update",
    input: z.object({ orderId }),
    async run({ admin }, input) {
      await limit(admin.userId);
      const result = await bookShipment(input.orderId, { auto: false });
      return { orderId: input.orderId, ...result! };
    },
    audit: (_input, result) => ({
      action: "order.dtdc_book",
      entityType: "order",
      entityId: result.orderId,
      summary: result.booked ? `Booked DTDC consignment ${result.trackingNumber}` : "DTDC booking failed",
    }),
  }),

  defineOp({
    name: "orders.dtdcSetNumber",
    permission: "orders.update",
    input: z.object({ orderId, trackingNumber: trackingNumberSchema, expectedDelivery: z.string().trim().max(60) }),
    async run({ admin }, input) {
      await limit(admin.userId);
      await setTrackingNumber(input.orderId, input.trackingNumber, input.expectedDelivery);
      // Tracking starts now. The number is already saved, so a courier problem doesn't fail the action.
      const check = dtdcConfig() && dtdcCallsAllowed() ? await syncShipment(input.orderId).catch(() => null) : null;
      return { orderId: input.orderId, check, autoStatus: (await readDtdcSettings()).autoStatus };
    },
    audit: (input, result) => ({
      action: "order.dtdc_number",
      entityType: "order",
      entityId: result.orderId,
      summary: `Set DTDC consignment number ${input.trackingNumber}${result.check?.advanced ? ` (order moved to ${result.check.stage?.replace(/_/g, " ")})` : ""}`,
    }),
  }),

  defineOp({
    name: "orders.dtdcCheck",
    permission: "orders.update",
    input: z.object({ orderId }),
    async run({ admin }, input) {
      await limit(admin.userId);
      return { orderId: input.orderId, ...(await syncShipment(input.orderId)) };
    },
    audit: (_input, result) =>
      result.advanced
        ? { action: "order.dtdc_status", entityType: "order", entityId: result.orderId, summary: `DTDC tracking moved the order to ${result.stage?.replace(/_/g, " ")}` }
        : null,
  }),

  defineOp({
    name: "orders.dtdcCancel",
    permission: "orders.update",
    input: z.object({ orderId }),
    async run({ admin }, input) {
      await limit(admin.userId);
      await cancelShipment(input.orderId);
      return { orderId: input.orderId };
    },
    audit: (_input, result) => ({ action: "order.dtdc_cancel", entityType: "order", entityId: result.orderId, summary: "Cancelled the DTDC booking" }),
  }),

  defineOp({
    name: "settings.saveDtdc",
    permission: "settings.manage",
    input: dtdcSettingsSchema,
    async run({ admin }, input) {
      const row = await queryOne<{ before: unknown }>(
        `with prev as (select value from store_settings where key = 'dtdc')
         insert into store_settings (key, value, is_public, updated_by) values ('dtdc', $1::jsonb, false, $2)
         on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by
         returning (select value from prev) as before`,
        [JSON.stringify(input), admin.userId],
      );
      return { before: row?.before ?? null };
    },
    audit: (input, result) => ({ action: "settings.dtdc", entityType: "settings", entityId: "dtdc", summary: "Updated DTDC settings", metadata: { before: result.before, after: input } }),
  }),
];
