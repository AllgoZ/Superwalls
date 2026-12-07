# WhatsApp order notifications: plan and status

Brief: `prompts/metawhatsapp.md`. Written 2026-12-03, last updated 2026-12-05. **Built and deployed; five messages for two paid orders recorded as sent (2026-12-05), no delivery receipts yet.** The notification switches are on. DTDC was added afterwards: see [dtdc-plan.md](dtdc-plan.md).

## What the project actually has

(As found on 2026-12-03, before the work.)

| Brief assumes | Found |
|---|---|
| DTDC integration | **None.** No courier calls, tracking number column or tracking job |
| Shipping workflow | Staff move paid orders `placed → confirmed → processing → shipped → out_for_delivery → delivered` by hand |
| Notification feature | Switches in Settings → Notifications that only stored a preference |
| WhatsApp opt-in | Not collected |
| Templates | None in the sending number's account (the owner's first ones were in a second account without a number) |

## Owner decisions (2026-12-03)

- Opt-in: a **pre-ticked** checkbox on the checkout review step.
- DTDC: the owner has API access and will supply the details; connect it afterwards.
- Templates: first written by the owner; then, at the owner's request, all five were submitted through the API to the sending number's account on 2026-12-03. Confirmed, shipped and delivered copy the owner's wording; out for delivery and cancelled were drafted here.

## Design

```
order status event (paid, shipped, out for delivery, delivered, cancelled)
   └─ database trigger ─▶ whatsapp_messages (one row per order and type: the idempotency control)
                              └─ dispatcher, after the response ─▶ Meta Cloud API
                                      ▲                                  │
        admin retry / cron route ─────┘          signed webhook ◀────────┘ sent, delivered, read, failed
```

- **Nothing in payment or order SQL changes.** The trigger swallows its own errors, so it cannot undo a payment.
- The recipient is the mobile number the customer enters at checkout with the delivery address (guest or signed in).
- A row is queued only when the customer opted in and the order is paid. Abandoned unpaid checkouts never queue one. Sandbox-gateway orders are ignored.
- Sending respects the admin notification switches: *Order confirmation* (confirmed and cancelled), *Shipping updates* (shipped, out for delivery), *Delivery updates* (delivered). All are off until turned on.
- Outside Vercel production, only numbers in `WHATSAPP_TEST_RECIPIENTS` are messaged.
- Temporary failures retry after 1, 5, 30 and 120 minutes (5 attempts). Permanent ones stop. If Meta's answer is lost, the row is marked failed instead of resent, to avoid duplicates.
- A queued message older than 24 hours is skipped, not sent late.

## Steps

| # | Step | State |
|---|---|---|
| 1 | Connect credentials, read-only check (`npm run whatsapp:check`) | Done |
| 2 | Migration `0011_whatsapp.sql` | **Applied** to the live database (confirmed 2026-12-05) |
| 3 | Service, dispatcher, webhook, cron route, admin card, opt-in | Done in code |
| 4 | Templates and mapping (`src/lib/server/whatsapp/templates.ts`) | All five **approved** and matching the mapping on 2026-12-05 (`npm run whatsapp:check`) |
| 5 | DTDC: tracking number, shipment and status sync | Built and deployed 2026-12-05, no parcel followed through yet ([dtdc-plan.md](dtdc-plan.md)) |
| 6 | Vercel environment variables, deploy | Owner |
| 7 | Meta webhook URL and subscription (only after deploy) | Owner |
| 8 | Test with controlled orders | Needs a test number; receipts also need 6 and 7 |

## Needed from the owner

**WhatsApp**

1. A read of the two drafted texts (out for delivery, cancelled).
2. A decision on the wording flaws: `order_shipped` has no name variable ("Hello !") and its "Track Order" button opens `/track` without a tracking code; `order_cancelled` says "If you have already paid". Edits need re-approval.
3. A phone number of your own for `WHATSAPP_TEST_RECIPIENTS`.
4. A successful deployment (committed and pushed on 2026-12-05), with the `WHATSAPP_*` variables in Vercel (leave the test list out).
5. A payment method in WhatsApp Manager, if none is set.
6. The three switches in Settings → Notifications (testing needs them on too).
7. A line in the Privacy page: the mobile number is shared with Meta (WhatsApp) for order updates.

**DTDC** (asked before the integration was built; the current open points are in [dtdc-plan.md](dtdc-plan.md))

1. API documentation (PDF or portal pages) for the product you have: shipment creation, tracking, cancellation.
2. Test and production base URLs.
3. Credentials, placed in `.env.local` (never in chat): API key or token, customer code, tracking username and password if separate.
4. Account settings: service type, pickup (origin) address and PIN code, default package weight and size, COD is never used.
5. Whether DTDC pushes status updates to a webhook, or tracking must be polled.
6. Should the admin create the DTDC shipment with a button, or do you create it in DTDC's portal and only enter the AWB number?
7. The public tracking link format for an AWB number.

## Webhook setup (after deploy)

1. Vercel: set `WHATSAPP_APP_SECRET` and `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, redeploy.
2. Meta app → WhatsApp → Configuration: callback URL `https://www.superwalls.in/api/webhooks/whatsapp`, the verify token, subscribe to the `messages` field.
3. Subscribe the app to the WhatsApp Business Account (the check script reports whether any app is subscribed).

## Retries and cron

Each order event sends that order's queued messages. Rows waiting for a retry need `GET /api/cron/whatsapp` with `Authorization: Bearer $CRON_SECRET`, called every few minutes by a scheduler (or retry from the admin order page).

## Test procedure

Use a real phone you own, listed in `WHATSAPP_TEST_RECIPIENTS`. Locally use Razorpay **test** keys (the sandbox gateway is ignored). Turn the notification switches on.

| # | Test | Steps | Expect |
|---|---|---|---|
| 1 | Confirmation | Pay a test order with the box ticked | One message; admin order page shows Sent, then Delivered once the webhook works |
| 2 | Shipped | Admin: Confirm → Start processing → Mark as shipped | Sends only when the order has a DTDC consignment number and an expected delivery; otherwise the row is marked skipped |
| 3 | Out for delivery | Admin: Out for delivery | One message |
| 4 | Delivered | Admin: Mark as delivered | One message |
| 5 | Cancelled | Cancel another paid test order | One cancellation message |
| 6 | Invalid number | Covered by automated checks (checkout already refuses invalid mobiles) | Row failed, no request to Meta |
| 7 | No opt-in | Pay with the box unticked | No row; admin card says the customer did not opt in |
| 8 | Meta failure | Set a wrong `WHATSAPP_API_VERSION` locally, restart, place an order | Row failed with the reason; payment and order unaffected |
| 9 | Duplicate event | Reload the return page; Razorpay resends its webhook | Still one row and one message |
| 10 | Status webhook | Open the message on the phone | Status moves to Delivered, then Read |
