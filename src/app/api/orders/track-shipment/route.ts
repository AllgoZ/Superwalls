import { trackShipmentRequestSchema } from "@/lib/checkout/contract";
import { publicTracking } from "@/lib/server/dtdc/public-tracking";
import { ApiError } from "@/lib/server/errors";
import { clientIp, enforceRateLimit, handle, json, readJson } from "@/lib/server/http";

/**
 * Parcel status by order number or tracking number. Order numbers are guessable, so the answer carries no personal
 * data and lookups are limited per IP, per minute and per hour.
 */
export function POST(request: Request) {
  return handle(async () => {
    const ip = clientIp(request);
    await enforceRateLimit("shipment-ip", ip, 15, 60);
    await enforceRateLimit("shipment-ip-hour", ip, 120, 3600);
    const { reference } = await readJson(request, trackShipmentRequestSchema, 500);
    const tracking = await publicTracking(reference);
    if (!tracking) throw new ApiError("NOT_FOUND", "We couldn't find a shipment with that number. Please check it and try again.");
    return json({ tracking });
  });
}
