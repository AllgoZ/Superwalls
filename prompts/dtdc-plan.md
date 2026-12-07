# DTDC integration plan

**Status (2026-12-05):** built, migration `0012` applied, deployed (`9bfd590`). Owner steps 1 and 2 are done. First real results below; no parcel has been followed to delivery. Back-office only: nothing is added to customer pages.

## Goal

1. A paid order creates a consignment in DTDC with the customer's delivery address.
2. When DTDC shows it picked up or moving, the order becomes **Shipped** and the existing WhatsApp
   "shipped" message goes out with the consignment number.
3. When DTDC shows it delivered, the order becomes **Delivered** and the "delivered" message goes out.

Checkout, prices, payment and the storefront do not change.

## What is known, and what is not

Checked with our key (read-only): `https://pxapi.dtdc.in`, header `api-key`; the key is accepted by the
label and tracking routes; a wrong key gets 401.

Not proven until the first real parcel:

| Unknown | How the build copes |
| --- | --- |
| Booking body DTDC requires (shape comes from community code) | DTDC's refusal reason is shown on the order; fields are editable in Settings → DTDC; the number can be typed by hand |
| Whether a booked consignment can be edited in the DTDC portal | Book first test order and look |
| Format of the tracking reply | Only an exact list of status words moves an order; the raw reply is stored for inspection |
| Whether DTDC gives an expected delivery date | Staff entry, else DTDC's date, else the owner's estimate text; otherwise "shipped" is not sent |
| Webhooks | None found: the site asks DTDC (button and cron) |

## Design

- **Migration `0012_dtdc.sql`**: table `shipments` (one per order, RLS on, no browser grants) and
  `advance_order_from_courier()`: paid, non-cancelled orders only, forwards only, one recorded event per
  step, so the existing WhatsApp trigger queues the messages. A jump straight to delivered does not send
  the older "shipped" / "out for delivery" messages.
- **`src/lib/server/dtdc/`**: HTTP client, request builder, reply parser, shipment service.
- **Booking**: after a verified payment, with `after()`, when "Book automatically" is on. Never fails the
  order. One automatic attempt; an unclear result is never retried automatically. Manual button on the order.
- **Nothing invented**: pickup address, weight and size are sent only if the owner entered them.
- **Status**: "Check DTDC status" on the order; `GET /api/cron/dtdc` (`CRON_SECRET`) for all open shipments.
- **Admin**: DTDC card on the order page (book, check, type a number, cancel booking) and Settings → DTDC.
  Existing permissions `orders.update` and `settings.manage`.
- **Safety**: both switches start off; DTDC is called only by the live site unless
  `DTDC_ALLOW_NON_PRODUCTION=true` (local and live share one database); sandbox payments never book.
- **One small change to existing code**: the WhatsApp dispatcher reads the consignment number and expected
  delivery; the payment event handler also schedules the booking.

## Owner steps

1. ~~Approve applying migration 0012 to the database.~~ Done 2026-12-05.
2. ~~Add `DTDC_API` and `DTDC_LOGIN_ID` in Vercel (server-only), then deploy.~~ In place (a live booking reached DTDC).
3. Settings → DTDC: delivery estimate, pickup details if DTDC needs them, then the two switches.
4. Settings → Notifications: shipping and delivery updates on.
5. For messages within minutes, call `/api/cron/dtdc` every 15 minutes from a scheduler (Vercel Hobby
   cron runs once a day only).
6. Mention DTDC in the Privacy Policy (name, phone and address are shared with it).

## First real results (2026-12-05)

- **Booking refused:** `WRONG_INPUT`, Destination Address Line 1 too short (door number only). Proposed, not made: send door number and area together as line 1; show DTDC's full message.
- **Portal-made consignment, tracked read-only:** `status` and `events[].type` with `event_time` in epoch ms; seen `softdata_upload`, `pickup_awaited`; service type `LITE`; no expected delivery field. The parser leaves the order where it is, as intended.
- **Plugin Orders:** no way for a custom site to add waiting orders was found (DTDC's WordPress plugins book directly). Open question for DTDC.
- **Instead, for now:** the admin Excel and PDF downloads (built, not deployed) and hand-typed consignment numbers.
- **Ask DTDC:** Plugin Orders API; required fields and limits; enabled service types; editing and cancelling; charging point; pre-allotted numbers; status list; expected delivery; webhook; test environment; their Excel upload sample.

## First real test

1. Place a real order with a full address and WhatsApp ticked.
2. Open the order in admin: the DTDC card shows a number, or DTDC's reason for refusing.
3. Find that number in the DTDC portal and finish the details there.
4. After pickup, press **Check DTDC status**. If the order does not move, the card shows the status word DTDC
   returned; that word and the stored reply are what the parser needs.
