# Tracking numbers, three WhatsApp messages and customer parcel tracking

Owner's request, 2026-12-07. It replaces the 2026-12-05 rule that DTDC is back-office only.

## Goal

1. Staff add a DTDC tracking number to a paid order in the admin panel; tracking starts when they save it.
2. The customer gets three WhatsApp messages: **confirmed**, **shipped**, **delivered**.
3. On `/track` the customer enters their order number or tracking number and sees DTDC's full journey.

## Flow

```
payment verified ───────────────▶ WhatsApp "confirmed" (unchanged)
staff saves tracking number ─▶ ask DTDC now ─▶ parcel with DTDC? ─▶ order = shipped ─▶ "shipped"
later checks (daily cron, "Check DTDC status", a customer opening /track)
                              ─▶ DTDC says delivered ─▶ order = delivered ─▶ "delivered"
```

## Changes

| # | Area | Change |
|---|---|---|
| 1 | Status words | Add `intransittohub` and `booked_at_hub` (seen in a real DTDC reply) as "shipped" |
| 2 | WhatsApp | The out-for-delivery message is no longer sent; the cancellation message is unchanged |
| 3 | Admin order page | The tracking number box is open when there is none; saving also asks DTDC |
| 4 | New API | `POST /api/orders/track-shipment` with `{ reference }`, rate limited per IP |
| 5 | `/track` | New order-number / tracking-number lookup; the private-link lookup stays as it is |

No database migration, new environment variable or new package. Order, payment, checkout and stock code is not touched.

## Privacy rules for the public lookup

Order numbers can be guessed, so the answer holds **no** name, phone, address, items or amount: only the order
number, tracking number, stage, expected delivery and DTDC's event name, hub and time. DTDC is asked only about
numbers saved on a paid order of this shop, so the lookup can't be used to track other parcels with our key.
Free-text and proof fields in DTDC's reply (notes, receiver, signatures, pictures) are never passed on.

A customer opening `/track` moves the order only when "Update orders automatically" is on, after the response.

## Needed from the owner to see it work live

- Settings → DTDC courier: turn on **Update orders automatically**, and enter a **delivery estimate**
  (DTDC sends no date, and the "shipped" message is skipped without one).
- The scheduled check runs once a day on this hosting plan. For quicker messages, have a scheduler call
  `/api/cron/dtdc` every 15-30 minutes with the cron secret.
- Deploy (not done as part of this work).

## Not verified yet

DTDC's words for "out for delivery" and "delivered" have not been seen in a real reply. Check one delivered
consignment and confirm `parse.ts` reads it.
